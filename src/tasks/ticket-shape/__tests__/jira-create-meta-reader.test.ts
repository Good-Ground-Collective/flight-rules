import { describe, expect, it, vi } from "vitest";
import { JiraCreateMetaReader } from "../jira-create-meta-reader.js";

const path = "/issue/createmeta/SMP/issuetypes/10001";
const entry = (fieldId: string, extra: Record<string, unknown> = {}) => ({ fieldId, name: `Name ${fieldId}`, ...extra });

function readerOver(pages: unknown[], signal?: AbortSignal) {
  const request = vi.fn();
  for (const page of pages) request.mockResolvedValueOnce(page);
  request.mockResolvedValue({ fields: [] });
  return { request, reader: new JiraCreateMetaReader({ requester: { request }, signal }) };
}

describe("JiraCreateMetaReader requirementFields", () => {
  it("counts a repeated field id once and asks for the next page by the distinct count", async () => {
    const { reader, request } = readerOver([
      { fields: [entry("a"), entry("b")], total: 3 },
      { fields: [entry("b"), entry("c")], total: 3 },
    ]);

    expect((await reader.requirementFields(path)).map((field) => field.fieldId)).toEqual(["a", "b", "c"]);
    expect(request.mock.calls.map((call) => call[3])).toEqual([
      { startAt: 0, maxResults: 100 },
      { startAt: 2, maxResults: 100 },
    ]);
  });

  it("stops at a page that holds only ids it has already seen", async () => {
    const { reader, request } = readerOver([
      { fields: [entry("a")], total: 5 },
      { fields: [entry("a")], total: 5 },
    ]);

    await reader.requirementFields(path);

    expect(request).toHaveBeenCalledTimes(2);
  });

  it("reads a list under values, or none at all", async () => {
    expect((await readerOver([{ values: [entry("a")], total: 1 }]).reader.requirementFields(path)).length).toBe(1);
    expect(await readerOver([{ total: 0 }]).reader.requirementFields(path)).toEqual([]);
  });

  it("ignores a malformed schema and rejects a malformed required flag", async () => {
    const tolerated = await readerOver([{ fields: [entry("a", { schema: 7 })], total: 1 }]).reader.requirementFields(path);
    expect(tolerated).toHaveLength(1);

    await expect(readerOver([{ fields: [entry("a", { required: "yes" })] }]).reader.requirementFields(path)).rejects.toThrow();
  });

  it("sends no signal when none is given", async () => {
    const { reader, request } = readerOver([{ fields: [] }]);

    await reader.requirementFields(path);

    expect(request.mock.calls[0]).toHaveLength(4);
  });
});

describe("JiraCreateMetaReader offeredFields", () => {
  it("advances by raw page length, so a repeated id is kept and paging stops at the total", async () => {
    const { reader, request } = readerOver([
      { fields: [entry("a"), entry("b")], total: 4 },
      { fields: [entry("b"), entry("c")], total: 4 },
    ]);

    expect((await reader.offeredFields(path)).map((field) => field.fieldId)).toEqual(["a", "b", "b", "c"]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[3]).toEqual({ startAt: 2, maxResults: 100 });
  });

  it("rejects a list under values, a missing list and a malformed schema", async () => {
    await expect(readerOver([{ values: [entry("a")], total: 1 }]).reader.offeredFields(path)).rejects.toThrow();
    await expect(readerOver([{ total: 0 }]).reader.offeredFields(path)).rejects.toThrow();
    await expect(readerOver([{ fields: [entry("a", { schema: {} })] }]).reader.offeredFields(path)).rejects.toThrow();
  });

  it("does not read required or hasDefaultValue", async () => {
    const found = await readerOver([{ fields: [entry("a", { required: "maybe", hasDefaultValue: 3 })] }]).reader.offeredFields(path);

    expect(found).toHaveLength(1);
  });

  it("passes its abort signal on every request", async () => {
    const signal = new AbortController().signal;
    const { reader, request } = readerOver([{ fields: [entry("a")], total: 2 }, { fields: [entry("b")], total: 2 }], signal);

    await reader.offeredFields(path);

    expect(request.mock.calls.map((call) => call[4])).toEqual([signal, signal]);
  });
});

describe("JiraCreateMetaReader props", () => {
  it("rejects a requester that has no request member", () => {
    expect(() => new JiraCreateMetaReader({ requester: {} as never })).toThrow("expected a Jira requester");
  });
});
