import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adfBuilder } from "../../tasks/jira-task-tracker/adf.js";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { FileTicketShapeStore } from "../../tasks/ticket-shape/file-ticket-shape-store.js";

const request = vi.hoisted(() => vi.fn());
vi.mock("../../tasks/jira-task-tracker/jira-client.js", () => ({
  JiraClient: class {
    request = request;
  },
}));

import { JiraTaskTracker } from "../../tasks/jira-task-tracker/jira-task-tracker.js";
import { DefaultTrackerReadOperations } from "../tracker-read-operations.js";

const site = "sample-site.atlassian.net";
const catalog = [
  { id: "customfield_90001", name: "What happened", schema: { type: "string" } },
  { id: "customfield_90002", name: "Should have", schema: { type: "string" } },
  { id: "customfield_90003", name: "Did instead", schema: { type: "string" } },
];
const fieldValues: Record<string, unknown> = {
  customfield_90001: "The save button does nothing.",
  customfield_90002: "A saved record",
  customfield_90003: "Nothing happens",
};

const operationsFor = (mappings: object) => {
  const home = mkdtempSync(join(tmpdir(), "flight-rules-mapped-"));
  mkdirSync(join(home, "config.d"));
  writeFileSync(join(home, "config.d", "10-sample.json"), JSON.stringify(mappings));
  const tracker = new JiraTaskTracker({
    token: "tok",
    host: site,
    email: "me@sample-site.test",
    project: "SMP",
    ticketShapes: new FileTicketShapeStore({ home: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: home } }) }),
  });
  const registry = new DefaultTrackerReadOperations({ getTracker: () => tracker }).operations();
  const ticketGet = registry.find((operation) => operation.id === "ticket-get");
  if (ticketGet === undefined) throw new Error("ticket-get is not registered");
  return (input: { id: string; section?: string }) => ticketGet.handler(ticketGet.inputSchema.parse(input));
};

const bugReportMapping = {
  jira: [
    {
      site,
      project: "SMP",
      issueTypes: ["Bug Report"],
      format: "bug-report",
      sections: {
        symptom: "customfield_90001",
        "expected-vs-actual": { Expected: "Should have", Actual: "Did instead" },
      },
    },
  ],
};

describe("ticket get on a Bug Report ticket of a project mapped to bug-report", () => {
  beforeEach(() => {
    request.mockReset();
    request.mockImplementation((method: string, path: string, _body?: unknown, params?: Record<string, string>) => {
      if (path === "/issueLinkType") return Promise.resolve({ issueLinkTypes: [{ id: "1", name: "Blocks", inward: "is blocked by", outward: "blocks" }] });
      if (path === "/field") return Promise.resolve(catalog);
      if (path === "/issue/SMP-1" && params?.["fields"]?.includes("summary")) {
        return Promise.resolve({
          id: "1",
          key: "SMP-1",
          fields: {
            summary: "Sample",
            status: { name: "To Do" },
            labels: [],
            assignee: null,
            description: adfBuilder.doc("## Fixed When\n\n- [ ] It saves"),
            issuetype: { id: "10100", name: "Bug Report" },
            issuelinks: [],
            updated: "2026-07-10T00:00:00.000Z",
          },
        });
      }
      if (path === "/issue/SMP-1") {
        return Promise.resolve({ key: "SMP-1", fields: Object.fromEntries((params?.["fields"] ?? "").split(",").map((id) => [id, fieldValues[id]])) });
      }
      throw new Error(`unexpected ${method} ${path}`);
    });
  });

  it("reads, validates against the bug report sections and reports bodyFormat, with no metadata", async () => {
    const result = await operationsFor(bugReportMapping)({ id: "SMP-1" });

    expect(result).toMatchObject({
      issueType: "Bug Report",
      metadata: {},
      bodyFormat: "bug-report",
      bodyValidation: { format: "bug-report" },
    });
    expect(result).toHaveProperty("body", expect.stringContaining("## Symptom\n\nThe save button does nothing."));
  });

  it("judges the assembled body: the sections the fields supply are not missing", async () => {
    const result = await operationsFor(bugReportMapping)({ id: "SMP-1" });
    const problems = (result as { bodyValidation: { problems: { section: string }[] } }).bodyValidation.problems;

    expect(problems.map((problem) => problem.section)).not.toContain("symptom");
    expect(problems.map((problem) => problem.section)).not.toContain("expectedVsActual");
  });

  it("returns a mapped section, including one built from several fields", async () => {
    const result = await operationsFor(bugReportMapping)({ id: "SMP-1", section: "expected-vs-actual" });

    expect(result).toEqual({
      id: "SMP-1",
      section: "expected-vs-actual",
      format: "bug-report",
      markdown: "**Expected:** A saved record\n\n**Actual:** Nothing happens",
    });
  });

  it("reads the same ticket as a layered body when no mapping covers it", async () => {
    const result = await operationsFor({ jira: [] })({ id: "SMP-1" });

    expect(result).toMatchObject({ bodyValidation: { format: "layered-body" } });
    expect(result).not.toHaveProperty("bodyFormat");
  });
});
