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

import { JiraApiError } from "../jira-api-error.js";
import { AmbiguousBugIssueTypeError } from "../ambiguous-bug-issue-type-error.js";
import { JiraTaskTracker } from "../jira-task-tracker.js";
import { EmptyRequiredSectionError, ReadOnlyMappedSectionError, UnwritableRequiredFieldError } from "../mapped-ticket/mapped-ticket-errors.js";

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
  { id: "description", name: "Description", schema: { type: "string", system: "description" } },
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
    issueTypes?: { id: string; name: string }[];
  } = {},
) => {
  const description = options.description ?? jiraAdfMetadataService.splice(doc("## Solution\n\nFix it."), { repository: "acme/widgets" });
  request.mockImplementation((method: string, path: string, _body?: unknown, params?: Record<string, string | number>) => {
    if (method === "GET" && path === "/issueLinkType") return Promise.resolve({ issueLinkTypes: [{ id: "1", name: "Blocks", inward: "is blocked by", outward: "blocks" }] });
    if (method === "GET" && path === "/field") return Promise.resolve(catalog);
    if (method === "GET" && path === "/issue/createmeta/SMP/issuetypes") {
      return Promise.resolve({ issueTypes: options.issueTypes ?? [{ id: "10001", name: "Story" }, { id: "10002", name: "Bug" }] });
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

  it("keeps an image in a changed rich-text section as inline media", async () => {
    installFakeJira();
    const uuid = "11111111-1111-1111-1111-111111111111";
    const section = `New symptom\n\n![Pasted](attachment:${uuid})`;

    await makeTracker(storeOf([mapping()])).updateTicketDescription("SMP-1", { body: `## Symptom\n\n${section}\n\n## Steps To Reproduce\n\n1. old step` });

    const written = putBody().fields["customfield_90001"];
    expect(written).toEqual(markdownAdfConverter.toAdf(section, { "pasted.png": { mediaUuid: uuid, collection: "" } }));
    expect(JSON.stringify(written)).toContain("mediaSingle");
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

  it("returns text before the first heading to the description and keeps the hidden copy of a mapped section in place", async () => {
    installFakeJira({ description: doc("Intro line.\n\n## Symptom\n\nStale copy\n\n## Solution\n\nFix it.") });
    const tracker = makeTracker(storeOf([mapping()]));
    const read = await tracker.getTicket("SMP-1");
    expect(read.body.startsWith("Intro line.\n\n## Symptom\n\nOld symptom")).toBe(true);

    await tracker.updateTicketDescription("SMP-1", { body: read.body.replace("Old symptom", "Fresh symptom") });

    const sent = putBody().fields;
    expect(sent["customfield_90001"]).toEqual(adfOf("Fresh symptom"));
    expect(sent["description"]).toEqual(jiraAdfMetadataService.splice(adfOf("Intro line.\n\n## Symptom\n\nStale copy\n\n## Solution\n\nFix it."), {}));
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

describe("JiraTaskTracker on a mapped ticket kept in its description", () => {
  const sections: JiraMapping["sections"] = {
    symptom: "customfield_90001",
    "steps-to-reproduce": "customfield_90002",
    environment: { Impact: "customfield_90003", Expected: "customfield_90004" },
  };
  const description = "## Symptom\n\nOld symptom\n\n## Environment\n\nStaging, build 7\n\n## Fixed When\n\n- [ ] done";

  beforeEach(() => {
    request.mockReset();
    for (const key of Object.keys(fieldValues)) Reflect.deleteProperty(fieldValues, key);
  });

  const edit = async (from: string, change: (body: string) => string) => {
    installFakeJira({ description: doc(from) });
    const tracker = makeTracker(storeOf([mapping({ sections })]));
    const read = await tracker.getTicket("SMP-1");
    await tracker.updateTicketDescription("SMP-1", { body: change(read.body) });
    return read;
  };
  const writtenDescription = (markdown: string) => jiraAdfMetadataService.splice(adfOf(markdown), {});

  it("reads sections whose fields are empty from the description, with no warning", async () => {
    installFakeJira({ description: doc(description) });

    const ticket = await makeTracker(storeOf([mapping({ sections })])).getTicket("SMP-1");

    expect(ticket.body).toContain("## Symptom\n\nOld symptom");
    expect(ticket.body).toContain("## Environment\n\nStaging, build 7");
    expect(ticket.body.match(/## Symptom/g)).toHaveLength(1);
    expect(ticket).not.toHaveProperty("warnings");
  });

  it("falls back section by section when only some fields are filled", async () => {
    fieldValues["customfield_90003"] = { value: "High" };
    installFakeJira({ description: doc(description) });

    const ticket = await makeTracker(storeOf([mapping({ sections })])).getTicket("SMP-1");

    expect(ticket.body).toContain("## Symptom\n\nOld symptom");
    expect(ticket.body).toContain("## Environment\n\n**Impact:** High");
    expect(ticket.warnings).toEqual([
      'Section "Environment" has different text in its mapped fields and in the description; the fields are shown. Remove the old copy from the description in Jira once it is no longer needed',
    ]);
  });

  it("writes edited sections back to the description they were read from, several-field ones included", async () => {
    await edit(description, (body) => body.replace("Old symptom", "New symptom").replace("build 7", "build 8"));

    expect(putBody().fields).toEqual({
      description: writtenDescription(description.replace("Old symptom", "New symptom").replace("build 7", "build 8")),
    });
  });

  it("writes a section empty in both places to its text field, or to the description when it has none", async () => {
    await edit("## Fixed When\n\n- [ ] done", () => "## Symptom\n\nNew\n\n## Environment\n\nStaging\n\n## Fixed When\n\n- [ ] done");

    expect(putBody().fields).toEqual({
      customfield_90001: adfOf("New"),
      description: writtenDescription("## Environment\n\nStaging\n\n## Fixed When\n\n- [ ] done"),
    });
  });

  it("leaves no empty headings in the description when an unfilled ticket is passed back", async () => {
    await edit("## Fixed When\n\n- [ ] done", (body) => body);

    expect(putBody().fields).toEqual({ description: writtenDescription("## Fixed When\n\n- [ ] done") });
  });

  it("keeps the description's copy behind filled fields when another section is edited", async () => {
    fieldValues["customfield_90003"] = { value: "High" };

    await edit(description, (body) => body.replace("Old symptom", "New symptom"));

    expect(putBody().fields).toEqual({ description: writtenDescription(description.replace("Old symptom", "New symptom")) });
  });

  it("drops the description's copy when the edit empties the section, so it does not come back", async () => {
    fieldValues["customfield_90001"] = doc("Field symptom");

    await edit(description, (body) => body.replace("Field symptom", ""));

    expect(putBody().fields).toEqual({
      customfield_90001: null,
      description: writtenDescription("## Environment\n\nStaging, build 7\n\n## Fixed When\n\n- [ ] done"),
    });
  });

  it("keeps an image in a hidden copy as inline media", async () => {
    fieldValues["customfield_90001"] = doc("Field symptom");
    const uuid = "11111111-1111-1111-1111-111111111111";
    const image = `![Shot](attachment:${uuid})`;
    installFakeJira({ description: markdownAdfConverter.toAdf(`## Symptom\n\n${image}`, { [uuid]: { mediaUuid: uuid, collection: "" } }) });
    const tracker = makeTracker(storeOf([mapping({ sections })]));
    const read = await tracker.getTicket("SMP-1");
    expect(read.body).not.toContain(uuid);

    await tracker.updateTicketDescription("SMP-1", { body: read.body.replace("Field symptom", "Newer") });

    expect(JSON.stringify(putBody().fields["description"])).toContain("mediaSingle");
  });
});

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const withExpand = () => ({
  type: "doc",
  version: 1,
  content: [paragraph("before"), { type: "expand", attrs: { title: "Log" }, content: [paragraph("trace")] }, paragraph("after")],
});

describe("JiraTaskTracker.updateTicketDescription on a field holding a collapsible block", () => {
  beforeEach(() => {
    request.mockReset();
    for (const key of Object.keys(fieldValues)) Reflect.deleteProperty(fieldValues, key);
    fieldValues["customfield_90001"] = withExpand();
    fieldValues["customfield_90002"] = "1. old step";
  });

  const readThenPassBack = async (sections: JiraMapping["sections"], description = "## Fixed When\n\n- [ ] done") => {
    installFakeJira({ description: doc(description) });
    const tracker = makeTracker(storeOf([mapping({ sections })]));
    const read = await tracker.getTicket("SMP-1");
    await tracker.updateTicketDescription("SMP-1", { body: read.body });
    return read.body;
  };

  it("writes no mapped field and keeps the description when a one-field section holds an expand with text around it", async () => {
    const body = await readThenPassBack({ symptom: "customfield_90001", "steps-to-reproduce": "customfield_90002" });

    expect(body).toContain("<details>");
    expect(Object.keys(putBody().fields)).toEqual(["description"]);
    expect(putBody().fields["description"]).toEqual(jiraAdfMetadataService.splice(adfOf("## Fixed When\n\n- [ ] done"), {}));
  });

  it("passes back a several-field read-only section holding an expand without a read-only error", async () => {
    fieldValues["customfield_90004"] = withExpand();
    fieldValues["customfield_90005"] = "Nothing happens";

    await readThenPassBack({ "expected-vs-actual": { Expected: "customfield_90004", Actual: "customfield_90005" } });

    expect(Object.keys(putBody().fields)).toEqual(["description"]);
  });

  it("passes back a field with an unterminated code fence without clearing the other mapped fields", async () => {
    fieldValues["customfield_90002"] = "run\n```\nfoo";
    fieldValues["customfield_90001"] = doc("hi");

    await readThenPassBack({ "steps-to-reproduce": "customfield_90002", symptom: "customfield_90001" });

    expect(Object.keys(putBody().fields)).toEqual(["description"]);
  });

  it("keeps an unrecognised details block of the description in the description", async () => {
    const tail = "<details><summary>Scratch</summary>\n\nnotes\n\n</details>";

    await readThenPassBack({ symptom: "customfield_90001" }, `## Fixed When\n\n- [ ] done\n\n${tail}`);

    expect(Object.keys(putBody().fields)).toEqual(["description"]);
    expect(putBody().fields["description"]).toEqual(jiraAdfMetadataService.splice(adfOf(`## Fixed When\n\n- [ ] done\n\n${tail}`), {}));
  });

  it("keeps the block in its field when another section is edited", async () => {
    installFakeJira({ description: doc("## Fixed When\n\n- [ ] done") });
    const tracker = makeTracker(storeOf([mapping()]));
    const read = await tracker.getTicket("SMP-1");

    await tracker.updateTicketDescription("SMP-1", { body: read.body.replace("1. old step", "1. new step") });

    expect(Object.keys(putBody().fields).sort()).toEqual(["customfield_90002", "description"]);
  });

  it("keeps the block in its field when text of that section is edited", async () => {
    installFakeJira({ description: doc("## Fixed When\n\n- [ ] done\n\n<details><summary>Scratch</summary>\n\nnotes\n\n</details>") });
    const tracker = makeTracker(storeOf([mapping()]));
    const read = await tracker.getTicket("SMP-1");

    await tracker.updateTicketDescription("SMP-1", { body: read.body.replace("before", "earlier") });

    const written = markdownAdfConverter.toMarkdown((putBody().fields["customfield_90001"] as { content: never[] }).content);
    expect(written).toContain("earlier");
    expect(written).toContain("trace");
    expect(written).toContain("after");
    const description = markdownAdfConverter.toMarkdown((putBody().fields["description"] as { content: never[] }).content);
    expect(description).toContain("Scratch");
    expect(description).not.toContain("trace");
  });
});

describe("JiraTaskTracker on a section mapped to Jira's description field", () => {
  beforeEach(() => {
    request.mockReset();
    for (const key of Object.keys(fieldValues)) Reflect.deleteProperty(fieldValues, key);
  });

  it("refuses an edit that changes the section before any PUT, naming the section and the field", async () => {
    installFakeJira();
    const tracker = makeTracker(storeOf([mapping({ sections: { symptom: "description" } })]));

    const failure = await tracker
      .updateTicketDescription("SMP-1", { body: "## Symptom\n\nchanged text" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ReadOnlyMappedSectionError);
    expect((failure as Error).message).toContain('"Symptom"');
    expect((failure as Error).message).toContain("Description (description)");
    expect(calls("PUT")).toHaveLength(0);
  });

  it("refuses a create that fills the section before any POST, naming the section and the field", async () => {
    installFakeJira();
    const tracker = makeTracker(storeOf([mapping({ sections: { symptom: "description" } })]));

    const failure = await tracker
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes\n\n## Solution\n\nFix it.", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ReadOnlyMappedSectionError);
    expect((failure as Error).message).toContain('"Symptom"');
    expect((failure as Error).message).toContain("Description (description)");
    expect(calls("POST")).toHaveLength(0);
  });
});

describe("JiraTaskTracker.createTicket with a required field a mapped section writes", () => {
  beforeEach(() => {
    request.mockReset();
  });

  const required = [{ fieldId: "customfield_90001", name: "Symptom text", required: true }];

  it.each([
    ["missing", "## Solution\n\nFix it."],
    ["empty", "## Symptom\n\n## Solution\n\nFix it."],
  ])("fails before any POST when the body's section is %s, naming the field and the section to fill", async (_case, body) => {
    installFakeJira({ required });

    const failure = await makeTracker(storeOf([mapping()]))
      .createTicket({ title: "T", body, labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(EmptyRequiredSectionError);
    expect((failure as Error).message).toContain('"Symptom text" (customfield_90001)');
    expect((failure as Error).message).toContain('"Symptom" section');
    expect((failure as Error).message).toContain("body must fill");
    expect(calls("POST")).toHaveLength(0);
  });

  it("names a required typed field its own section maps to as unwritable, not as a section to fill", async () => {
    installFakeJira({ required: [{ fieldId: "customfield_90003", name: "Impact", required: true }] });
    const sections = { symptom: "customfield_90001", environment: "customfield_90003" };

    const failure = await makeTracker(storeOf([mapping({ sections })]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnwritableRequiredFieldError);
    expect((failure as UnwritableRequiredFieldError).fields).toEqual([{ id: "customfield_90003", name: "Impact" }]);
    expect((failure as Error).message).toContain('"Impact" (customfield_90003)');
    expect((failure as Error).message).toContain('flight-rules cannot write "Impact" (customfield_90003)');
    expect((failure as Error).message).not.toContain("body must fill");
    expect((failure as Error).message).not.toMatch(/map a text section|has no section|fill/i);
    expect(calls("POST")).toHaveLength(0);
  });

  it("says flight-rules cannot write a required typed field no section maps", async () => {
    installFakeJira({ required: [{ fieldId: "customfield_90006", name: "Team", required: true }] });

    const failure = await makeTracker(storeOf([mapping()]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnwritableRequiredFieldError);
    expect((failure as Error).message).toContain('flight-rules cannot write "Team" (customfield_90006)');
    expect((failure as Error).message).not.toMatch(/map a text section|has no section|fill/i);
    expect(calls("POST")).toHaveLength(0);
  });

  it("says flight-rules cannot write a typed field the mapping references by name", async () => {
    installFakeJira({ required: [{ fieldId: "customfield_90003", name: "Impact", required: true }] });

    const failure = await makeTracker(storeOf([mapping({ sections: { symptom: "customfield_90001", "steps-to-reproduce": "Impact" } })]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnwritableRequiredFieldError);
    expect((failure as Error).message).toContain('flight-rules cannot write "Impact" (customfield_90003)');
    expect((failure as Error).message).not.toMatch(/map a text section|has no section|fill/i);
  });

  it("keeps the mapping advice for a required text field no section maps", async () => {
    installFakeJira({ required: [{ fieldId: "customfield_90004", name: "Expected", required: true }] });

    const failure = await makeTracker(storeOf([mapping()]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnwritableRequiredFieldError);
    expect((failure as Error).message).toContain('has no section that writes "Expected" (customfield_90004)');
    expect((failure as Error).message).toContain("map a text section to that field");
    expect(calls("POST")).toHaveLength(0);
  });

  it("fetches the field catalog once when a required typed field fails the create", async () => {
    installFakeJira({ required: [{ fieldId: "customfield_90006", name: "Team", required: true }] });

    await makeTracker(storeOf([mapping()]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(request.mock.calls.filter(([verb, path]) => verb === "GET" && path === "/field")).toHaveLength(1);
  });

  it("places each of a typed field and an unmapped text field in its own part of one message", async () => {
    installFakeJira({
      required: [
        { fieldId: "customfield_90003", name: "Impact", required: true },
        { fieldId: "customfield_90004", name: "Expected", required: true },
      ],
    });

    const failure = await makeTracker(storeOf([mapping()]))
      .createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnwritableRequiredFieldError);
    expect((failure as UnwritableRequiredFieldError).fields).toEqual([
      { id: "customfield_90003", name: "Impact" },
      { id: "customfield_90004", name: "Expected" },
    ]);
    const message = (failure as Error).message;
    expect(message).toContain('flight-rules cannot write "Impact" (customfield_90003)');
    expect(message).toContain('has no section that writes "Expected" (customfield_90004)');
    const typedPart = message.slice(message.indexOf("flight-rules cannot write"), message.indexOf("The ticket shape mapping"));
    expect(typedPart).not.toContain("Expected");
    expect(calls("POST")).toHaveLength(0);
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

  it("writes a new ticket's several-field and typed sections to the description", async () => {
    installFakeJira();
    const sections = {
      symptom: "customfield_90001",
      environment: "customfield_90003",
      "expected-vs-actual": { Expected: "customfield_90004", Actual: "customfield_90005" },
    };
    const unwritable = "## Environment\n\nStaging\n\n## Expected vs Actual\n\n**Expected:** x";

    await makeTracker(storeOf([mapping({ sections })])).createTicket({ title: "T", body: `## Symptom\n\nIt crashes\n\n${unwritable}`, labels: [] });

    const [, , created] = calls("POST")[0] ?? [];
    expect(created.fields).toMatchObject({
      customfield_90001: adfOf("It crashes"),
      description: jiraAdfMetadataService.splice(adfOf(unwritable), {}),
    });
    expect(Object.keys(created.fields).filter((id) => id.startsWith("customfield_"))).toEqual(["customfield_90001"]);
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

describe("JiraTaskTracker creating a bug on a project with its own bug type", () => {
  const withoutBug = [{ id: "10001", name: "Story" }, { id: "10100", name: "Bug Report" }];
  const bugMapping = () => mapping({ issueTypes: ["Bug Report"], format: "bug-report" });
  const createdType = () => {
    const [, , created] = calls("POST")[0] ?? [];
    return created.fields.issuetype;
  };

  beforeEach(() => {
    request.mockReset();
  });

  it("creates the mapped type for an explicit bug, with that mapping's fields", async () => {
    installFakeJira({ issueTypes: withoutBug });

    await makeTracker(storeOf([bugMapping()])).createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" });

    expect(createdType()).toEqual({ name: "Bug Report" });
    const [, , created] = calls("POST")[0] ?? [];
    expect(JSON.stringify(created.fields.customfield_90001)).toContain("It crashes");
  });

  it("creates the mapped type for a bug recognized from the body, instead of a Story", async () => {
    installFakeJira({ issueTypes: withoutBug });

    await makeTracker(storeOf([bugMapping()])).createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug", kindInferred: true });

    expect(createdType()).toEqual({ name: "Bug Report" });
  });

  it("matches the mapped type by id and reports its body format", async () => {
    installFakeJira({ issueTypes: withoutBug });
    const store = storeOf([mapping({ issueTypes: ["10100"], format: "bug-report" })]);

    await expect(makeTracker(store).getNewTicketBodyFormat({ kind: "bug" })).resolves.toBe("bug-report");
  });

  it("creates the type listed by id, with that mapping's fields", async () => {
    installFakeJira({ issueTypes: withoutBug });
    const store = storeOf([mapping({ issueTypes: ["10100"], format: "bug-report" })]);

    await makeTracker(store).createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" });

    expect(createdType()).toEqual({ name: "Bug Report" });
    const [, , created] = calls("POST")[0] ?? [];
    expect(JSON.stringify(created.fields.customfield_90001)).toContain("It crashes");
  });

  it("fails before any write, naming every qualifying type", async () => {
    installFakeJira({ issueTypes: [...withoutBug, { id: "10101", name: "Defect" }] });
    const store = storeOf([bugMapping(), mapping({ issueTypes: ["Defect"], format: "bug-report" })]);

    const create = makeTracker(store).createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" });

    await expect(create).rejects.toThrow(AmbiguousBugIssueTypeError);
    await expect(create).rejects.toMatchObject({ candidates: ["Bug Report", "Defect"] });
    expect(calls("POST")).toHaveLength(0);
  });

  it("fails before any write for a bug recognized from the body, instead of creating a Story", async () => {
    installFakeJira({ issueTypes: [...withoutBug, { id: "10101", name: "Defect" }] });
    const store = storeOf([bugMapping(), mapping({ issueTypes: ["Defect"], format: "bug-report" })]);

    const create = makeTracker(store).createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug", kindInferred: true });

    await expect(create).rejects.toThrow(AmbiguousBugIssueTypeError);
    await expect(create).rejects.toMatchObject({ candidates: ["Bug Report", "Defect"] });
    expect(calls("POST")).toHaveLength(0);
  });

  it("keeps today's behavior without a mapped bug type", async () => {
    installFakeJira({ issueTypes: withoutBug });

    await expect(
      makeTracker(noTicketShapes).createTicket({ title: "T", body: "## Symptom\n\nx", labels: [], kind: "bug" }),
    ).rejects.toThrow('Issue type "Bug" is not available');
    await makeTracker(noTicketShapes).createTicket({ title: "T", body: "## Symptom\n\nx", labels: [], kind: "bug", kindInferred: true });
    expect(createdType()).toEqual({ name: "Story" });
  });

  it("still creates Bug when the project has one, even with a mapped bug type listed", async () => {
    installFakeJira({ issueTypes: [...withoutBug, { id: "10002", name: "Bug" }] });

    await makeTracker(storeOf([bugMapping()])).createTicket({ title: "T", body: "## Symptom\n\nIt crashes", labels: [], kind: "bug" });

    expect(createdType()).toEqual({ name: "Bug" });
  });
});

describe("JiraTaskTracker.createTicket on a mapped project whose reporter is refused", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("names the requester in the description and in no mapped field", async () => {
    installFakeJira();
    const fake = request.getMockImplementation();
    request.mockImplementation((method: string, path: string, body?: { fields?: Record<string, unknown> }, params?: unknown) => {
      if (method === "GET" && path === "/user") return Promise.resolve({ displayName: "Ada Lovelace" });
      if (method === "POST" && path === "/issue" && body?.fields?.["reporter"] !== undefined)
        return Promise.reject(new JiraApiError(403, [], { reporter: "no permission" }));
      return fake?.(method, path, body, params);
    });

    await makeTracker(storeOf([mapping()])).createTicket({
      title: "T",
      body: "## Symptom\n\nIt breaks\n\n## Solution\n\nFix it.",
      labels: [],
      reporter: "acct-7",
    });

    const sent = calls("POST").at(-1)?.[2] as { fields: Record<string, unknown> };
    expect(sent.fields["customfield_90001"]).toEqual(adfOf("It breaks"));
    expect(sent.fields["description"]).toEqual(
      jiraAdfMetadataService.splice(adfOf("**Requested by:** Ada Lovelace\n\n## Solution\n\nFix it."), {}),
    );
  });
});
