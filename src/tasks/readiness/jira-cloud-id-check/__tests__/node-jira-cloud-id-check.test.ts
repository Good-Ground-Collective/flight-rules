import { afterEach, describe, expect, it, vi } from "vitest";
import { NodeJiraCloudIdCheck } from "../node-jira-cloud-id-check.js";

const cloudId = "abcdefab-2222-4333-8444-555555555555";
const address = "https://acme.atlassian.net/_edge/tenant_info";

function inspect(answer: (init?: RequestInit) => Promise<Response>, timeoutMs = 1000) {
  const requests: Array<RequestInit | undefined> = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (url !== address) return Promise.reject(new Error(`unexpected request to ${url}`));
    requests.push(init);
    return answer(init);
  });
  const result = new NodeJiraCloudIdCheck({ host: "acme.atlassian.net", cloudId, timeoutMs }).inspect();
  return { result, requests };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("NodeJiraCloudIdCheck", () => {
  it("passes when the site gives the configured id, in either case, and sends no credential", async () => {
    const { result, requests } = inspect(() => Promise.resolve(Response.json({ cloudId: cloudId.toUpperCase() })));

    await expect(result).resolves.toMatchObject({ name: "jira:cloud-id", ok: true, required: false });
    expect(requests.map((init) => init?.headers)).toEqual([undefined]);
  });

  it("warns and points to the site's address when the site gives another id", async () => {
    const { result } = inspect(() =>
      Promise.resolve(Response.json({ cloudId: "99999999-2222-4333-8444-555555555555" })),
    );

    await expect(result).resolves.toMatchObject({
      ok: false,
      required: false,
      remedy: expect.stringContaining(address),
    });
  });

  it.each([
    ["the site cannot be reached", () => Promise.reject(new TypeError("fetch failed"))],
    ["the answer is not JSON", () => Promise.resolve(new Response("<html>"))],
    ["the answer has no cloud id", () => Promise.resolve(Response.json({}))],
  ])("gives no entry when %s", async (_, answer: () => Promise<Response>) => {
    await expect(inspect(answer).result).resolves.toBeUndefined();
  });

  it("gives no entry and drops the body when the site answers with an error", async () => {
    const response = new Response("missing", { status: 404 });

    await expect(inspect(() => Promise.resolve(response)).result).resolves.toBeUndefined();
    expect(response.bodyUsed).toBe(true);
  });

  it("stops waiting at the timeout", async () => {
    const stalled = (init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));

    await expect(inspect(stalled, 10).result).resolves.toBeUndefined();
  });
});
