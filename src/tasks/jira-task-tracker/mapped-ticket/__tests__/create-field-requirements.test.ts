import { describe, expect, it, vi } from "vitest";
import type { JiraRequester } from "../../../ticket-shape/jira-requester.js";
import { JiraCreateFieldRequirements } from "../create-field-requirements.js";

const meta = (fieldId: string, extra: Record<string, unknown> = {}) => ({ fieldId, name: `Name ${fieldId}`, required: true, ...extra });
const query = { project: "SMP", issueTypeId: "10001", supplied: [] as string[] };

const requirementsFor = (pages: unknown[]) => {
  const request = vi.fn();
  for (const page of pages) request.mockResolvedValueOnce(page);
  request.mockResolvedValue({ values: [] });
  const client: JiraRequester = { request };

  return { request, requirements: new JiraCreateFieldRequirements({ client }) };
};

describe("JiraCreateFieldRequirements", () => {
  it("reads fields from a page that returns them under values", async () => {
    const { requirements } = requirementsFor([{ values: [meta("customfield_90001")], total: 1 }]);

    expect(await requirements.unfilled(query)).toEqual([{ id: "customfield_90001", name: "Name customfield_90001" }]);
  });

  it("reads one request when the response has no total", async () => {
    const { requirements, request } = requirementsFor([{ fields: [meta("customfield_90001")] }]);

    await requirements.unfilled(query);

    expect(request).toHaveBeenCalledTimes(1);
  });

  it("stops at an empty page", async () => {
    const { requirements, request } = requirementsFor([{ values: [meta("customfield_90001")], total: 5 }, { values: [], total: 5 }]);

    await requirements.unfilled(query);

    expect(request).toHaveBeenCalledTimes(2);
  });

  it("reads every page up to the total", async () => {
    const { requirements } = requirementsFor([
      { values: [meta("customfield_90001")], total: 2 },
      { values: [meta("customfield_90002")], total: 2 },
    ]);

    expect((await requirements.unfilled(query)).map((field) => field.id)).toEqual(["customfield_90001", "customfield_90002"]);
  });

  it("leaves out the project, issue type, reporter, fields with defaults and fields already supplied", async () => {
    const { requirements } = requirementsFor([
      {
        values: [
          meta("project"),
          meta("issuetype"),
          meta("reporter"),
          meta("customfield_90002", { hasDefaultValue: true }),
          meta("customfield_90003"),
          meta("customfield_90004", { required: false }),
          meta("customfield_90005"),
        ],
        total: 7,
      },
    ]);

    expect(await requirements.unfilled({ ...query, supplied: ["customfield_90003"] })).toEqual([
      { id: "customfield_90005", name: "Name customfield_90005" },
    ]);
  });
});
