import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeResource {
  id: string;
  url: string;
  name: string;
  scopes: string[];
}

export interface FakeSignInBehaviour {
  /** What `/start` sends back instead of a ticket. */
  error?: "access_denied" | "provider_error";
  /** Replaces the whole answer of `/token`. */
  token?: (response: ServerResponse) => void;
  /** Replaces the whole answer of the sites list. */
  sites?: (response: ServerResponse) => void;
  resources?: FakeResource[];
  ticket?: string;
}

export interface FakeSignInService {
  serviceUrl: string;
  sitesUrl: string;
  /** Requests received at `/token`. */
  tokenRequests(): { ticket: string; verifier: string }[];
  behaviour: FakeSignInBehaviour;
  close(): Promise<void>;
}

export const jiraCloudId = "11111111-1111-4111-8111-111111111111";
export const otherCloudId = "22222222-2222-4222-8222-222222222222";

export const acme: FakeResource[] = [
  { id: jiraCloudId, url: "https://acme.atlassian.net", name: "acme", scopes: ["read:jira-work", "write:jira-work"] },
  { id: jiraCloudId, url: "https://acme.atlassian.net", name: "acme", scopes: ["read:confluence-content.all"] },
];

export const beta: FakeResource = {
  id: otherCloudId,
  url: "https://beta.atlassian.net",
  name: "beta",
  scopes: ["read:issue:jira"],
};

export const secretAccessToken = "fake-access-token-secret";
export const secretLogin = "fake-sealed-login-secret";

export function answerJson(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
}

/**
 * The sign-in service and Atlassian's list of sites on one loopback port. As the real service
 * does, it checks what `/start` is given, redirects to the caller's loopback port, and gives
 * tokens once for a ticket whose verifier matches the challenge.
 */
export async function startFakeSignInService(behaviour: FakeSignInBehaviour = {}): Promise<FakeSignInService> {
  const challenges = new Map<string, string>();
  const requests: { ticket: string; verifier: string }[] = [];

  const start = (url: URL, response: ServerResponse): void => {
    const port = url.searchParams.get("port") ?? "";
    const challenge = url.searchParams.get("challenge") ?? "";
    const state = url.searchParams.get("state") ?? "";
    if (!/^\d{4,5}$/.test(port) || !/^[A-Za-z0-9_-]{43}$/.test(challenge) || state.length < 22) {
      response.writeHead(400).end("bad start");
      return;
    }

    const ticket = fake.behaviour.ticket ?? randomUUID();
    challenges.set(ticket, challenge);
    const answer = fake.behaviour.error === undefined ? { ticket, state } : { error: fake.behaviour.error, state };
    response.writeHead(302, { location: `http://127.0.0.1:${port}/callback?${new URLSearchParams(answer).toString()}` }).end();
  };

  const token = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    let text = "";
    for await (const chunk of request) text += String(chunk);
    const body = JSON.parse(text) as { ticket: string; verifier: string };
    requests.push(body);
    if (fake.behaviour.token !== undefined) return fake.behaviour.token(response);

    const challenge = createHash("sha256").update(body.verifier).digest("base64url");
    if (challenges.get(body.ticket) !== challenge) {
      return answerJson(response, 400, { statusCode: 400, code: "SIGN_IN_REFUSED", message: "refused" });
    }
    challenges.delete(body.ticket);
    answerJson(response, 200, {
      accessToken: secretAccessToken,
      expiresAt: "2030-01-01T00:00:00+00:00",
      scope: "read:jira-work offline_access",
      login: secretLogin,
    });
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/flight-rules/start") return start(url, response);
    if (url.pathname === "/flight-rules/token") return void token(request, response);
    if (url.pathname === "/sites" && request.headers.authorization === `Bearer ${secretAccessToken}`) {
      if (fake.behaviour.sites !== undefined) return fake.behaviour.sites(response);
      return answerJson(response, 200, fake.behaviour.resources ?? acme);
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const fake: FakeSignInService = {
    serviceUrl: `${origin}/flight-rules`,
    sitesUrl: `${origin}/sites`,
    tokenRequests: () => [...requests],
    behaviour,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return fake;
}

/** Where the service sends the browser after the person has answered. */
export async function redirectedTo(startAddress: string): Promise<string> {
  const response = await fetch(startAddress, { redirect: "manual" });
  await response.body?.cancel();
  return response.headers.get("location") ?? "";
}
