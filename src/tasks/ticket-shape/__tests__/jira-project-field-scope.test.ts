import { describe, expect, it } from "vitest";
import { JiraProjectFieldScope } from "../jira-project-field-scope.js";
import type { JiraRequester } from "../jira-requester.js";

type Call = { path: string; startAt: number | undefined; maxResults: number | undefined };

class PagedJira implements JiraRequester {
  readonly calls: Call[] = [];

  private readonly all: { fieldId: string; name: string; schema: { type: string } }[];
  private readonly reportTotal: boolean;

  constructor(props: { count: number; reportTotal: boolean }) {
    this.reportTotal = props.reportTotal;
    this.all = Array.from({ length: props.count }, (_, index) => ({
      fieldId: `customfield_${80000 + index}`,
      name: `Made up ${index}`,
      schema: { type: "string" },
    }));
  }

  async request(_method: string, path: string, _body?: unknown, query?: Record<string, unknown>): Promise<unknown> {
    const startAt = typeof query?.["startAt"] === "number" ? query["startAt"] : 0;
    const maxResults = typeof query?.["maxResults"] === "number" ? query["maxResults"] : 50;
    this.calls.push({ path, startAt, maxResults });
    if (path === "/issue/createmeta/PPP/issuetypes") {
      return { issueTypes: [{ id: "7001", name: "Defect" }], total: 1 };
    }
    const page = this.all.slice(startAt, startAt + maxResults);
    return this.reportTotal ? { fields: page, total: this.all.length } : { fields: page };
  }
}

describe("JiraProjectFieldScope paging", () => {
  it("reads every page when total is above the page size", async () => {
    const jira = new PagedJira({ count: 130, reportTotal: true });
    const found = await new JiraProjectFieldScope({ requester: jira }).fieldsFor("PPP", ["Defect"]);

    expect(found.fields.has("customfield_80125")).toBe(true);
    expect(found.fields.size).toBe(130);
    const typeCalls = jira.calls.filter((call) => call.path === "/issue/createmeta/PPP/issuetypes/7001");
    expect(typeCalls.map((call) => call.startAt)).toEqual([0, 100]);
  });

  it("reads only one page when total is absent", async () => {
    const jira = new PagedJira({ count: 130, reportTotal: false });
    const found = await new JiraProjectFieldScope({ requester: jira }).fieldsFor("PPP", ["Defect"]);

    expect(found.fields.size).toBe(100);
    expect(jira.calls.filter((call) => call.path === "/issue/createmeta/PPP/issuetypes/7001")).toHaveLength(1);
  });
});

describe("JiraProjectFieldScope caching", () => {
  it("requests each createmeta path once per project and issue type", async () => {
    const jira = new PagedJira({ count: 3, reportTotal: true });
    const scope = new JiraProjectFieldScope({ requester: jira });

    const first = await scope.fieldsFor("PPP", ["Defect"]);
    const second = await scope.fieldsFor("ppp", ["7001"]);

    expect(second.fields.size).toBe(first.fields.size);
    expect(jira.calls.map((call) => call.path)).toEqual([
      "/issue/createmeta/PPP/issuetypes",
      "/issue/createmeta/PPP/issuetypes/7001",
    ]);
  });
});
