import { describe, expect, it, vi } from "vitest";
import { RestJiraFieldResolver } from "../jira-field-resolver.js";

const catalog = [
  { id: "customfield_90001", name: "Impact", schema: { type: "option" } },
  { id: "customfield_90002", name: "Twin", schema: { type: "string" } },
  { id: "customfield_90003", name: "Twin", schema: { type: "string" } },
  { id: "summary", name: "Summary" },
];

describe("RestJiraFieldResolver", () => {
  it("finds a field by id or by name and lists the site's fields once", async () => {
    const request = vi.fn().mockResolvedValue(catalog);
    const resolver = new RestJiraFieldResolver({ client: { request } });

    expect((await resolver.find("customfield_90001"))?.name).toBe("Impact");
    expect((await resolver.find("impact"))?.id).toBe("customfield_90001");
    expect((await resolver.find("Summary"))?.schema).toEqual({});
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("GET", "/field");
  });

  it("resolves neither an unknown field nor a name shared by two fields", async () => {
    const resolver = new RestJiraFieldResolver({ client: { request: vi.fn().mockResolvedValue(catalog) } });

    expect(await resolver.find("Missing")).toBeUndefined();
    expect(await resolver.find("Twin")).toBeUndefined();
  });
});

describe("RestJiraFieldResolver after a failed read", () => {
  it("reads the field list again on the next lookup", async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error("Jira is down")).mockResolvedValueOnce(catalog);
    const resolver = new RestJiraFieldResolver({ client: { request } });

    await expect(resolver.find("Impact")).rejects.toThrow("Jira is down");
    expect((await resolver.find("Impact"))?.id).toBe("customfield_90001");
    expect(request).toHaveBeenCalledTimes(2);
  });
});
