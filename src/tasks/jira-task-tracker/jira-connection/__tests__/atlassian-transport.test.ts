import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url, {
      headers: { "Accept-Language": "", Authorization: authorization },
    });
  });

  it("releases a rate limited response before sending again", async () => {
    const limited = new Response("slow down", { status: 429, headers: { "Retry-After": "0" } });
    const fetchMock = vi.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await new SigningAtlassianTransport(connection).send(url, {});

    expect(limited.bodyUsed).toBe(true);
  });
});

describe("SigningAtlassianTransport on the wire", () => {
  let server: Server;
  let baseUrl: string;
  let seen: IncomingHttpHeaders[];
  let refusals: { status: number; headers?: Record<string, string> }[];

  beforeEach(async () => {
    seen = [];
    refusals = [];
    server = createServer((req, res) => {
      seen.push(req.headers);
      req.resume();
      req.on("end", () => {
        const { status, headers } = refusals.shift() ?? { status: 200 };
        res.writeHead(status, headers).end("{}");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const oauthConnection = {
    host: "acme.atlassian.net",
    cloudId: "11111111-2222-3333-4444-555555555555",
    accessToken: async () => "access",
  };
  const signIns = [
    { signIn: "an API token", props: connection },
    { signIn: "OAuth", props: oauthConnection },
  ];
  const payloads = [
    { payload: "a JSON request", body: () => "{}" },
    {
      payload: "an upload",
      body: () => {
        const form = new FormData();
        form.append("file", new Blob(["x"]), "x.txt");
        return form;
      },
    },
  ];
  const cases = signIns.flatMap((signIn) => payloads.map((payload) => ({ ...signIn, ...payload })));

  it.each(cases)("asks for the site's language with $signIn on $payload", async ({ props, body }) => {
    await new SigningAtlassianTransport(props).send(baseUrl, { method: "POST", body: body() });

    expect(seen.map((headers) => headers["accept-language"])).toEqual([""]);
  });

  const retries = [
    { cause: "a rate limit", refusal: { status: 429, headers: { "Retry-After": "0" } }, props: connection },
    {
      cause: "a renewed access token",
      refusal: { status: 401 },
      props: {
        ...oauthConnection,
        accessToken: async (refused?: string) => (refused === undefined ? "access" : "renewed"),
      },
    },
  ];

  it.each(retries)("asks for the site's language again when retrying after $cause", async ({ refusal, props }) => {
    refusals.push(refusal);

    await new SigningAtlassianTransport(props).send(baseUrl, {});

    expect(seen.map((headers) => headers["accept-language"])).toEqual(["", ""]);
  });
});
