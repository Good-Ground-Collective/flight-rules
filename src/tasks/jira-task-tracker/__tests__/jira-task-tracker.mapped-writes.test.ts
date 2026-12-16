import { beforeEach, describe, expect, it, vi } from "vitest";
import { adfBuilder } from "../adf.js";
import { jiraAdfMetadataService } from "../adf-metadata.js";
import { markdownAdfConverter } from "../markdown-adf.js";
import type { JiraMapping } from "../../ticket-shape/ticket-shape.schema.js";
import type { TicketShapeStore } from "../../ticket-shape/ticket-shape-store.js";
import { noTicketShapes } from "./no-ticket-shapes.js";

const request = vi.hoisted(() => vi.fn());
vi.mock("../jira-client.js", () => ({
  JiraClient: class {
    request = request;
  },
}));

import { JiraTaskTracker } from "../jira-task-tracker.js";
import { ReadOnlyMappedSectionError, UnwritableRequiredFieldError } from "../mapped-ticket/mapped-ticket-errors.js";

const site = "sample-site.atlassian.net";
const richType = "com.atlassian.jira.plugin.system.customfieldtypes:textarea";
const plainType = "com.atlassian.jira.plugin.system.customfieldtypes:textfield";

const catalog = [
  { id: "customfield_90001", name: "Symptom text", schema: { type: "string", custom: richType } },
  { id: "customfield_90002", name: "Repro steps", schema: { type: "string", custom: plainType } },
  { id: "customfield_90003", name: "Impact", schema: { type: "option" } },
  { id: "customfield_90004", name: "Expected", schema: { type: "string", custom: plainType } },
  { id: "customfield_90005", name: "Actual", schema: { type: "string", custom: plainType } },
  { id: "customfield_90006", name: "Team", schema: { type: "option" } },
];

const fieldValues: Record<string, unknown> = {};
const doc = (text: string) => adfBuilder.doc(text);

const mapping = (overrides: Partial<JiraMapping> = {}): JiraMapping => ({
  site,
  project: "SMP",
  sections: { symptom: "customfield_90001", "steps-to-reproduce": "customfield_90002" },
  ...overrides,
});

const storeOf = (mappings: JiraMapping[]): TicketShapeStore => ({
  load: () => ({ mappings: mappings.map((entry) => ({ ...entry, file: "config.json" })), problems: [] }),
  find: ({ project, issueType }) => {
    const found = mappings.filter(
      (entry) =>
        entry.project === project &&
        (entry.issueTypes === undefined || entry.issueTypes.some((type) => type === issueType)),
    );
    const chosen = found.at(-1);
    return chosen === undefined ? undefined : { ...chosen, file: "config.json" };
  },
});

const makeTracker = (store: TicketShapeStore) =>
  new JiraTaskTracker({ token: "tok", host: site, email: "me@sample-site.test", project: "SMP", ticketShapes: store });

const installFakeJira = (
  options: {
    description?: unknown;
    required?: { fieldId: string; name: string; required: boolean; hasDefaultValue?: boolean }[];
    pageSize?: number;
  } = {},
) => {
  const description = options.description ?? jiraAdfMetadataService.splice(doc("## Solution\n\nFix it."), { repository: "acme/widgets" });
  request.mockImplementation((method: string, path: string, _body?: unknown, params?: Record<string, string | number>) => {
    if (method === "GET" && path === "/issueLinkType") return Promise.resolve({ issueLinkTypes: [{ id: "1", name: "Blocks", inward: "is blocked by", outward: "blocks" }] });
    if (method === "GET" && path === "/field") return Promise.resolve(catalog);
    if (method === "GET" && path === "/issue/createmeta/SMP/issuetypes") {
      return Promise.resolve({ issueTypes: [{ id: "10001", name: "Story" }, { id: "10002", name: "Bug" }] });
    }
    if (method === "GET" && path.startsWith("/issue/createmeta/SMP/issuetypes/")) {
      const all = options.required ?? [];
      const startAt = Number(params?.["startAt"] ?? 0);
      const size = options.pageSize ?? 100;
      return Promise.resolve({ startAt, maxResults: size, total: all.length, fields: all.slice(startAt, startAt + size) });
    }
    if (method === "POST" && path === "/issue") return Promise.resolve({ id: "2", key: "SMP-2" });
    if (method === "PUT") return Promise.resolve(undefined);
    if (method === "GET" && path.startsWith("/issue/SMP-")) {
      const key = path.slice("/issue/".length);
      const requested = String(params?.["fields"] ?? "");
      if (requested.startsWith("customfield_")) {
        return Promise.resolve({ id: "1", key, fields: Object.fromEntries(requested.split(",").map((id) => [id, fieldValues[id] ?? null])) });
      }
      return Promise.resolve({
        id: "1",
        key,
        fields: {
          summary: "Sample",
          status: { name: "To Do" },
          labels: [],
          assignee: null,
          description,
          issuetype: { id: "10100", name: "Bug Report" },
          issuelinks: [],
          updated: "2026-07-10T00:00:00.000Z",
        },
      });
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
};

const calls = (method: string) => request.mock.calls.filter(([verb]) => verb === method);
const putBody = (): { fields: Record<string, unknown> } => {
  const [put] = calls("PUT");
  if (put === undefined) throw new Error("no PUT was sent");
  return put[2];
};
const adfOf = (markdown: string) => markdownAdfConverter.toAdf(markdown);
const withContext = (description: ReturnType<typeof adfOf>) => jiraAdfMetadataService.splice(description, { repository: "acme/widgets" });

describe("JiraTaskTracker.updateTicketDescription on a mapped project", () => {
  beforeEach(() => {
    request.mockReset();
    for (const key of Object.keys(fieldValues)) Reflect.deleteProperty(fieldValues, key);
    fieldValues["customfield_90001"] = doc("Old symptom");
    fieldValues["customfield_90002"] = "1. old step";
  });

  it("writes each changed one-field section to its field and the rest to the description in one update", async () => {
    installFakeJira();
    const body = "## Symptom\n\nNew symptom\n\n## Steps To Reproduce\n\n1. new step\n\n## Solution\n\nFix it harder.";

    await makeTracker(storeOf([mapping()])).updateTicketDescription("SMP-1", { body });

    expect(calls("PUT")).toHaveLength(1);
    expect(request).toHaveBeenCalledWith("PUT", "/issue/SMP-1", {
      fields: {
        customfield_90001: adfOf("New symptom"),
        customfield_90002: "1. new step",
        description: jiraAdfMetadataService.splice(adfOf("## Solution\n\nFix it harder."), { repository: "acme/widgets" }),
      },
    });
  });

  it("skips a section that reads back as it is, so lowered headings are never written to its field", async () => {
    fieldValues["customfield_90001"] = adfBuilder.doc("# Big\n\nbody");
    installFakeJira();
    const read = await makeTracker(storeOf([mapping()])).getTicket("SMP-1");
    expect(read.body).toContain("### Big");

    await makeTracker(storeOf([mapping()])).updateTicketDescription("SMP-1", { body: `${read.body}\n\nMore.` });

    expect(Object.keys(putBody().fields).sort()).toEqual(["description"]);
  });

  it("clears a mapped field whose section was emptied", async () => {
    installFakeJira();

    await makeTracker(storeOf([mapping()])).updateTicketDescription("SMP-1", {
      body: "## Symptom\n\n## Steps To Reproduce\n\n1. old step\n\n## Solution\n\nFix it.",
    });

    expect(putBody().fields).toMatchObject({ customfield_90001: null });
    expect(putBody().fields).not.toHaveProperty("customfield_90002");
  });

  it("returns text before the first heading to the description and drops the hidden stale copy of a mapped section", async () => {
    installFakeJira({ description: doc("Intro line.\n\n## Symptom\n\nStale copy\n\n## Solution\n\nFix it.") });
    const tracker = makeTracker(storeOf([mapping()]));
    const read = await tracker.getTicket("SMP-1");
    expect(read.body.startsWith("Intro line.\n\n## Symptom\n\nOld symptom")).toBe(true);

    await tracker.updateTicketDescription("SMP-1", { body: read.body.replace("Old symptom", "Fresh symptom") });

    const sent = putBody().fields;
    expect(sent["customfield_90001"]).toEqual(adfOf("Fresh symptom"));
    expect(sent["description"]).toEqual(jiraAdfMetadataService.splice(adfOf("Intro line.\n\n## Solution\n\nFix it."), {}));
  });

  it("writes a section whose field Jira no longer lists to the description", async () => {
    installFakeJira();
    const sections = { symptom: "customfield_90001", solution: "Removed field" };

    await makeTracker(storeOf([mapping({ sections })])).updateTicketDescription("SMP-1", {
      body: "## Symptom\n\nOld symptom\n\n## Solution\n\nNew fix.",
    });

    expect(putBody().fields).toEqual({ description: withContext(adfOf("## Solution\n\nNew fix.")) });
  });

  it("skips read-only sections the edit leaves as read and leaves their fields alone", async () => {
    fieldValues["customfield_90004"] = "A saved record";
    fieldValues["customfield_90005"] = "Nothing happens";
    fieldValues["customfield_90003"] = { value: "High" };
    installFakeJira();
    const sections = {
      symptom: "customfield_90001",
      "expected-vs-actual": { Expected: "customfield_90004", Actual: "customfield_90005" },
      environment: "customfield_90003",
    };
    const tracker = makeTracker(storeOf([mapping({ sections })]));
    const read = await tracker.getTicket("SMP-1");

    await tracker.updateTicketDescription("SMP-1", { body: read.body.replace("Old symptom", "Fixed symptom") });

    expect(Object.keys(putBody().fields).sort()).toEqual(["customfield_90001", "description"]);
  });

  it("refuses an edit that changes a several-field section before any write, naming it and its fields", async () => {
    fieldValues["customfield_90004"] = "A saved record";
    fieldValues["customfield_90005"] = "Nothing happens";
    installFakeJira();
    const sections = { "expected-vs-actual": { Expected: "customfield_90004", Actual: "customfield_90005" } };
    const tracker = makeTracker(storeOf([mapping({ sections })]));

    const failure = await tracker
      .updateTicketDescription("SMP-1", { body: "## Expected vs Actual\n\n**Expected:** Changed" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ReadOnlyMappedSectionError);
    expect((failure as Error).message).toContain('"Expected vs Actual"');
    expect((failure as Error).message).toContain("Expected (customfield_90004), Actual (customfield_90005)");
    expect(calls("PUT")).toHaveLength(0);
  });

  it("refuses an edit that changes a typed-field section before any write", async () => {
    fieldValues["customfield_90003"] = { value: "High" };
    installFakeJira();
    const tracker = makeTracker(storeOf([mapping({ sections: { environment: "customfield_90003" } })]));

    const failure = await tracker
      .updateTicketDescription("SMP-1", { body: "## Environment\n\nLow" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ReadOnlyMappedSectionError);
    expect((failure as Error).message).toContain('"Environment"');
    expect((failure as Error).message).toContain("Impact (customfield_90003)");
    expect(calls("PUT")).toHaveLength(0);
  });

  it("keeps the LLM Context block in the description", async () => {
    installFakeJira();

    await makeTracker(storeOf([mapping()])).updateTicketDescription("SMP-1", { body: "## Symptom\n\nNew\n\n## Solution\n\nFix it." });

    const description = putBody().fields["description"] as ReturnType<typeof adfBuilder.doc>;
    expect(jiraAdfMetadataService.parse(description)).toEqual({ repository: "acme/widgets" });
  });

  it("writes an unmapped project exactly as before, without reading fields", async () => {
    installFakeJira();

    await makeTracker(noTicketShapes).updateTicketDescription("SMP-1", { body: "## Symptom\n\nNew" });

    expect(request).toHaveBeenCalledWith("PUT", "/issue/SMP-1", {
      fields: { description: jiraAdfMetadataService.splice(adfOf("## Symptom\n\nNew"), { repository: "acme/widgets" }) },
    });
    expect(request.mock.calls.filter(([, path]) => path === "/field")).toHaveLength(0);
  });
});

describe("JiraTaskTracker.createTicket on a mapped project", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("writes mapped one-field sections to their fields and the rest to the description", async () => {
    installFakeJira();

    await makeTracker(storeOf([mapping()])).createTicket({
      title: "T",
      body: "## Symptom\n\nIt crashes\n\n## Steps To Reproduce\n\n1. open\n\n## Solution\n\nFix it.",
      labels: [],
      kind: "bug",
    });

    const [, , created] = calls("POST")[0] ?? [];
    expect(created.fields).toMatchObject({
      project: { key: "SMP" },
      issuetype: { name: "Bug" },
      customfield_90001: adfOf("It crashes"),
      customfield_90002: "1. open",
      description: jiraAdfMetadataService.splice(adfOf("## Solution\n\nFix it."), {}),
    });
  });

  it("fails naming a required field the mapping cannot write, across every page, before creating anything", async () => {
    installFakeJira({
      pageSize: 2,
      required: [
        { fieldId: "summary", name: "Summary", required: true },
        { fieldId: "customfield_90001", name: "Symptom text", required: true },
        { fieldId: "priority", name: "Priority", required: true, hasDefaultValue: true },
        { fieldId: "customfield_90006", name: "Team", required: true },
        { fieldId: "reporter", name: "Reporter", required: true },
      ],
    });

    const failure = await makeTracker(storeOf([mapping()]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnwritableRequiredFieldError);
    expect((failure as UnwritableRequiredFieldError).fields).toEqual([{ id: "customfield_90006", name: "Team" }]);
    expect((failure as Error).message).toContain('"Team" (customfield_90006)');
    expect(calls("POST")).toHaveLength(0);
  });

  it("refuses a new ticket whose body fills a several-field section", async () => {
    installFakeJira();
    const sections = { "expected-vs-actual": { Expected: "customfield_90004", Actual: "customfield_90005" } };

    const failure = await makeTracker(storeOf([mapping({ sections })]))
      .createTicket({ title: "T", body: "## Expected vs Actual\n\n**Expected:** x", labels: [] })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ReadOnlyMappedSectionError);
    expect(calls("POST")).toHaveLength(0);
  });

  it("creates on an unmapped project exactly as before, without asking for create metadata fields", async () => {
    installFakeJira();

    await makeTracker(noTicketShapes).createTicket({ title: "T", body: "## Solution\n\nFix it.", labels: [] });

    expect(request.mock.calls.filter(([, path]) => String(path).startsWith("/issue/createmeta/SMP/issuetypes/"))).toHaveLength(0);
    expect(request.mock.calls.filter(([, path]) => path === "/field")).toHaveLength(0);
    const [, , created] = calls("POST")[0] ?? [];
    expect(Object.keys(created.fields).sort()).toEqual(["description", "issuetype", "labels", "project", "summary"]);
  });
});

describe("JiraTaskTracker body format signals on a mapped project", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("reports the mapping's format for an existing ticket, and none without one", async () => {
    installFakeJira();
    const withFormat = storeOf([mapping({ issueTypes: ["Bug Report"], format: "bug-report" })]);

    const mapped = await makeTracker(withFormat).getTicketFormatSignals("SMP-1");
    const unmapped = await makeTracker(noTicketShapes).getTicketFormatSignals("SMP-1");

    expect(mapped).toMatchObject({ issueType: "Bug Report", bodyFormat: "bug-report" });
    expect(unmapped).not.toHaveProperty("bodyFormat");
  });

  it("reports the mapping's format for the type a new ticket would be created as", async () => {
    installFakeJira();
    const store = storeOf([mapping({ issueTypes: ["Bug"], format: "bug-report" })]);

    await expect(makeTracker(store).getNewTicketBodyFormat({ kind: "bug" })).resolves.toBe("bug-report");
    await expect(makeTracker(store).getNewTicketBodyFormat({ kind: "story" })).resolves.toBeUndefined();
  });
});
