import { describe, expect, it, vi } from "vitest";
import { SiteJiraFieldResolver } from "../jira-field-resolver.js";

const catalog = [
  { id: "customfield_90001", name: "Impact", schema: { type: "option", system: "impact" } },
  { id: "customfield_90002", name: "Twin", schema: { type: "string" } },
  { id: "customfield_90003", name: "Twin", schema: { type: "string" } },
  { id: "summary", name: "Summary" },
];

describe("SiteJiraFieldResolver", () => {
  it("tells a missing field from an ambiguous name and lists the matching ids", async () => {
    const resolver = new SiteJiraFieldResolver({ requester: { request: vi.fn().mockResolvedValue(catalog) } });

    expect(await resolver.resolve("Missing")).toEqual({ kind: "missing" });
    const twin = await resolver.resolve("twin");
    expect(twin.kind === "ambiguous" && twin.fields.map((field) => field.id)).toEqual(["customfield_90002", "customfield_90003"]);
  });

  it("keeps system and a missing schema as Jira reports them unless types are required", async () => {
    const lenient = new SiteJiraFieldResolver({ requester: { request: vi.fn().mockResolvedValue([...catalog, { id: "x", name: "Untyped", schema: {} }]) } });

    expect(await lenient.resolve("Impact")).toMatchObject({ field: { schema: { system: "impact" } } });
    expect(await lenient.resolve("Summary")).toEqual({ kind: "found", field: { id: "summary", name: "Summary" } });
    expect((await lenient.resolve("Untyped")).kind).toBe("found");
  });

  it("rejects a schema without a type when types are required", async () => {
    const strict = new SiteJiraFieldResolver({
      requester: { request: vi.fn().mockResolvedValue([{ id: "x", name: "Untyped", schema: {} }]) },
      requireFieldTypes: true,
    });

    await expect(strict.resolve("x")).rejects.toThrow();
  });

  it("keeps a failed read by default and reads again when asked to retry", async () => {
    const keeping = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(catalog);
    const kept = new SiteJiraFieldResolver({ requester: { request: keeping } });
    await expect(kept.resolve("Impact")).rejects.toThrow("down");
    await expect(kept.resolve("Impact")).rejects.toThrow("down");
    expect(keeping).toHaveBeenCalledTimes(1);

    const retrying = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(catalog);
    const again = new SiteJiraFieldResolver({ requester: { request: retrying }, retryAfterFailure: true });
    await expect(again.resolve("Impact")).rejects.toThrow("down");
    expect((await again.resolve("Impact")).kind).toBe("found");
  });

  it("sends the signal only when one is given", async () => {
    const signal = new AbortController().signal;
    const withSignal = vi.fn().mockResolvedValue(catalog);
    const withoutSignal = vi.fn().mockResolvedValue(catalog);

    await new SiteJiraFieldResolver({ requester: { request: withSignal }, signal }).resolve("Impact");
    await new SiteJiraFieldResolver({ requester: { request: withoutSignal } }).resolve("Impact");

    expect(withSignal).toHaveBeenCalledWith("GET", "/field", undefined, undefined, signal);
    expect(withoutSignal).toHaveBeenCalledWith("GET", "/field");
  });
});

describe("SiteJiraFieldResolver props", () => {
  it("rejects a requester that has no request member", () => {
    expect(() => new SiteJiraFieldResolver({ requester: {} as never })).toThrow("expected a Jira requester");
  });
});
