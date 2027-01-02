import { afterEach, describe, expect, it, vi } from "vitest";
import { SigningAtlassianTransport } from "../atlassian-transport.js";

const url = "https://acme.atlassian.net/rest/api/3/myself";
const connection = { host: "acme.atlassian.net", email: "me@acme.com", token: "tok" };
const authorization = `Basic ${Buffer.from("me@acme.com:tok").toString("base64")}`;

describe("SigningAtlassianTransport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("signs over an Authorization header the request already carries", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await new SigningAtlassianTransport(connection).send(url, { headers: { Authorization: "Bearer other" } });

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url, { headers: { Authorization: authorization } });
  });

  it("releases a rate limited response before sending again", async () => {
    const limited = new Response("slow down", { status: 429, headers: { "Retry-After": "0" } });
    const fetchMock = vi.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await new SigningAtlassianTransport(connection).send(url, {});

    expect(limited.bodyUsed).toBe(true);
  });
});
