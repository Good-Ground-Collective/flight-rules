import { beforeEach, describe, expect, it, vi } from "vitest";
import { adfBuilder } from "../adf.js";
import { blobSectionSource } from "../../body-sections/body-sections.js";
import type { JiraMapping } from "../../ticket-shape/ticket-shape.schema.js";
import type { TicketShapeStore } from "../../ticket-shape/ticket-shape-store.js";

const request = vi.hoisted(() => vi.fn());
vi.mock("../jira-client.js", () => ({
  JiraClient: class {
    request = request;
  },
}));

import { JiraTaskTracker } from "../jira-task-tracker.js";

const site = "sample-site.atlassian.net";
const doc = (text: string) => ({
  version: 1,
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const catalog = [
  { id: "customfield_90001", name: "Symptom text", schema: { type: "string" } },
  { id: "customfield_90002", name: "Expected", schema: { type: "string" } },
  { id: "customfield_90003", name: "Actual", schema: { type: "string" } },
  { id: "customfield_90004", name: "Impact", schema: { type: "option" } },
  { id: "customfield_90005", name: "Platforms", schema: { type: "array", items: "option" } },
  { id: "customfield_90006", name: "Seen on", schema: { type: "date" } },
  { id: "customfield_90007", name: "Link", schema: { type: "string", custom: "com.atlassian.jira.plugin.system.customfieldtypes:url" } },
  { id: "customfield_90008", name: "Owner", schema: { type: "user" } },
  { id: "customfield_90009", name: "Count", schema: { type: "number" } },
  { id: "customfield_90010", name: "Versions", schema: { type: "array", items: "version" } },
  { id: "customfield_90011", name: "Empty one", schema: { type: "string" } },
];

const fieldValues: Record<string, unknown> = {
  customfield_90001: doc("The save button does nothing."),
  customfield_90002: "A saved record",
  customfield_90003: "Nothing happens",
  customfield_90004: { value: "High" },
  customfield_90005: [{ value: "Web" }, { value: "iOS" }],
  customfield_90006: "2026-03-04",
  customfield_90007: "https://example.test/report",
  customfield_90008: { accountId: "acct-1", displayName: "Sample Person" },
  customfield_90009: 7,
  customfield_90010: [{ name: "1.0" }],
  customfield_90011: null,
};

const mapping = (overrides: Partial<JiraMapping>): JiraMapping => ({
  site,
  project: "SMP",
  sections: { symptom: "customfield_90001" },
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

const makeTracker = (mappings: JiraMapping[]) =>
  new JiraTaskTracker({
    token: "tok",
    host: site,
    email: "me@sample-site.test",
    project: "SMP",
    ticketShapes: storeOf(mappings),
  });

const installFakeJira = (issueType = { id: "10100", name: "Bug Report" }, description = adfBuilder.doc("## Solution\n\nFix it.\n\n## Notes\n\nKept")) => {
  request.mockImplementation((method: string, path: string, _body?: unknown, params?: Record<string, string>) => {
    if (method === "GET" && path === "/issueLinkType") return Promise.resolve({ issueLinkTypes: [{ id: "1", name: "Blocks", inward: "is blocked by", outward: "blocks" }] });
    if (method === "GET" && path === "/field") return Promise.resolve(catalog);
    if (method === "GET" && path === "/issue/SMP-1" && params?.["fields"]?.includes("summary")) {
      return Promise.resolve({
        id: "1",
        key: "SMP-1",
        fields: { summary: "Sample", status: { name: "To Do" }, labels: [], assignee: null, description, issuetype: issueType, issuelinks: [], updated: "2026-07-10T00:00:00.000Z" },
      });
    }
    if (method === "GET" && path === "/issue/SMP-1") {
      const fields = Object.fromEntries((params?.["fields"] ?? "").split(",").map((id) => [id, fieldValues[id]]));
      return Promise.resolve({ id: "1", key: "SMP-1", fields });
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
};

describe("JiraTaskTracker.getTicket on a mapped project", () => {
  beforeEach(() => {
    request.mockReset();
    fieldValues["customfield_90001"] = doc("The save button does nothing.");
  });

  it("builds the body from the mapped fields, then the description's unmapped sections", async () => {
    installFakeJira();
    const tracker = makeTracker([mapping({ sections: { symptom: "customfield_90001", environment: "Impact" } })]);

    const ticket = await tracker.getTicket("SMP-1");

    expect(ticket.body).toBe(
      "## Symptom\n\nThe save button does nothing.\n\n## Environment\n\nHigh\n\n## Solution\n\nFix it.\n\n## Notes\n\nKept",
    );
  });

  it("returns the mapping's format as bodyFormat and leaves it out when none is set", async () => {
    installFakeJira();

    const withFormat = await makeTracker([mapping({ issueTypes: ["Bug Report"], format: "bug-report" })]).getTicket("SMP-1");
    const without = await makeTracker([mapping({})]).getTicket("SMP-1");

    expect(withFormat.bodyFormat).toBe("bug-report");
    expect(without).not.toHaveProperty("bodyFormat");
  });

  it("matches a mapping that lists the issue type by id", async () => {
    installFakeJira();

    const ticket = await makeTracker([mapping({ issueTypes: ["10100"] })]).getTicket("SMP-1");

    expect(ticket.body).toContain("## Symptom\n\nThe save button does nothing.");
  });

  it("builds a two-field section as a labelled list", async () => {
    installFakeJira();
    const sections = { "expected-vs-actual": { Expected: "customfield_90002", Actual: "Actual" } };

    const ticket = await makeTracker([mapping({ sections })]).getTicket("SMP-1");

    expect(ticket.body).toContain("## Expected vs Actual\n\n**Expected:** A saved record\n\n**Actual:** Nothing happens");
  });

  it("builds an eight-field section in the mapping's order and leaves empty fields out", async () => {
    installFakeJira();
    const sections = {
      environment: {
        Impact: "customfield_90004",
        Platforms: "customfield_90005",
        "Seen on": "customfield_90006",
        Link: "customfield_90007",
        Owner: "customfield_90008",
        Count: "customfield_90009",
        Nothing: "customfield_90011",
        Report: "customfield_90001",
      },
    };

    const ticket = await makeTracker([mapping({ sections })]).getTicket("SMP-1");

    expect(ticket.body.split("\n\n").slice(0, 8)).toEqual([
      "## Environment",
      "**Impact:** High",
      "**Platforms:** Web, iOS",
      "**Seen on:** 2026-03-04",
      "**Link:** [https://example.test/report](https://example.test/report)",
      "**Owner:** Sample Person",
      "**Count:** 7",
      "**Report:** The save button does nothing.",
    ]);
    expect(ticket).not.toHaveProperty("warnings");
  });

  it("shows an unsupported field type as raw text under a warning", async () => {
    installFakeJira();

    const ticket = await makeTracker([mapping({ sections: { environment: "customfield_90010" } })]).getTicket("SMP-1");

    expect(ticket.body).toContain('## Environment\n\n[{"name":"1.0"}]');
    expect(ticket.warnings).toEqual(['Field "Versions" (customfield_90010) has unsupported type "array of version"; shown as raw text']);
  });

  it("reads an empty mapped field as an empty section", async () => {
    installFakeJira();

    const ticket = await makeTracker([mapping({ sections: { symptom: "customfield_90011" } })]).getTicket("SMP-1");

    expect(ticket.body.startsWith("## Symptom\n\n## Solution")).toBe(true);
  });

  it("keeps the description's section and warns when a mapped field no longer exists", async () => {
    installFakeJira();

    const ticket = await makeTracker([mapping({ sections: { solution: "Removed field" } })]).getTicket("SMP-1");

    expect(ticket.body).toContain("## Solution\n\nFix it.");
    expect(ticket.warnings).toEqual(['Field "Removed field" mapped to solution did not match exactly one Jira field; solution is read from the description']);
  });

  it("leaves a missing field out of a partly matched section and says so", async () => {
    installFakeJira();
    const sections = { environment: { A: "Removed field", B: "customfield_90002" } };

    const ticket = await makeTracker([mapping({ sections })]).getTicket("SMP-1");

    expect(ticket.body).toContain("## Environment\n\n**B:** A saved record");
    expect(ticket.warnings).toEqual(['Field "Removed field" mapped to environment did not match exactly one Jira field; the field is left out of environment']);
  });

  it("starts a list or code fence on its own lines under its label", async () => {
    installFakeJira();
    const sections = { "steps-to-reproduce": { Steps: "customfield_90001", Plain: "customfield_90002", Code: "customfield_90003" } };
    fieldValues["customfield_90001"] = "1. one\n2. two";
    fieldValues["customfield_90003"] = "```\ncode\n```";

    const ticket = await makeTracker([mapping({ sections })]).getTicket("SMP-1");

    expect(ticket.body).toContain("**Steps:**\n\n1. one\n2. two\n\n**Plain:** A saved record\n\n**Code:**\n\n```\ncode\n```");
  });

  it("reads a field with level-2 headings whole and keeps the real Fixed When", async () => {
    installFakeJira(
      { id: "10100", name: "Bug Report" },
      adfBuilder.doc("## Fixed When\n\n- [ ] real"),
    );
    fieldValues["customfield_90001"] = {
      version: 1,
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "intro" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "On mobile" }] },
        { type: "paragraph", content: [{ type: "text", text: "more" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Fixed When" }] },
      ],
    };

    const ticket = await makeTracker([mapping({ format: "bug-report" })]).getTicket("SMP-1");
    const sections = blobSectionSource.read({ body: ticket.body });

    expect(sections.symptom).toBe("intro\n\n### On mobile\n\nmore\n\n### Fixed When");
    expect(sections.fixedWhen).toContain("- [ ] real");
  });

  it("reads a mapped section as only the field text when the description has no headings", async () => {
    installFakeJira(undefined, adfBuilder.doc("Just a plain line."));

    const ticket = await makeTracker([mapping({ format: "bug-report" })]).getTicket("SMP-1");
    const sections = blobSectionSource.read({ body: ticket.body });

    expect(sections.symptom).toBe("The save button does nothing.");
  });

  it("reads a mapped ticket's status without listing fields or reading the issue twice", async () => {
    request.mockImplementation((method: string, path: string, _body?: unknown, params?: Record<string, string>) => {
      if (method === "GET" && path === "/issue/SMP-1" && params?.["fields"] === "status,statusCategory") {
        return Promise.resolve({ id: "1", key: "SMP-1", fields: { status: { name: "In Review" } } });
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    const status = await makeTracker([mapping({})]).getTicketStatus("SMP-1");

    expect(status).toBe("In Review");
    expect(request.mock.calls.filter(([, path]) => path === "/field")).toHaveLength(0);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("asks Jira for the mapped fields only and lists the site's fields once", async () => {
    installFakeJira();
    const tracker = makeTracker([mapping({ sections: { symptom: "customfield_90001", environment: "Impact" } })]);

    await tracker.getTicket("SMP-1");
    await tracker.getTicket("SMP-1");

    const fieldCatalogReads = request.mock.calls.filter(([, path]) => path === "/field");
    const valueReads = request.mock.calls.filter(([, path, , params]) => path === "/issue/SMP-1" && params?.fields === "customfield_90001,customfield_90004");
    expect(fieldCatalogReads).toHaveLength(1);
    expect(valueReads).toHaveLength(2);
  });

  it("reads a ticket no mapping covers exactly as before, with no extra request", async () => {
    installFakeJira();

    const ticket = await makeTracker([mapping({ project: "OTH" })]).getTicket("SMP-1");

    expect(ticket.body).toBe("## Solution\n\nFix it.\n\n## Notes\n\nKept");
    expect(ticket).not.toHaveProperty("bodyFormat");
    expect(ticket).not.toHaveProperty("warnings");
    expect(request.mock.calls.map(([, path]) => path).sort()).toEqual(["/issue/SMP-1", "/issueLinkType"]);
  });
});
