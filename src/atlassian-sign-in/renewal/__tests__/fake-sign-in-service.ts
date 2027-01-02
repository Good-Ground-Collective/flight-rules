import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";

export interface ReceivedRequest {
  method: string | undefined;
  path: string | undefined;
  headers: IncomingHttpHeaders;
  body: unknown;
}

export type FakeAnswer = (response: ServerResponse, received: ReceivedRequest) => void;

export interface FakeSignInService {
  address: string;
  requests: ReceivedRequest[];
  /** Replaces how every later request is answered. */
  answer(next: FakeAnswer): void;
  /** Resolves once this many requests have arrived. */
  received(count: number): Promise<void>;
  close(): Promise<void>;
}

export const hourAhead = (): string => new Date(Date.now() + 3_600_000).toISOString();

export function send(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  response.writeHead(status, { "Content-Type": "application/json", Connection: "close", ...headers });
  response.end(JSON.stringify(body));
}

export const renewedBody = (turn: number): Record<string, string> => ({
  accessToken: `access-${turn}`,
  expiresAt: hourAhead(),
  scope: "read:jira-work",
  login: `sealed-${turn}`,
});

/** A sign-in service on the loopback address. Until told otherwise it renews, numbering what it gives from 2. */
export async function startFakeSignInService(): Promise<FakeSignInService> {
  const requests: ReceivedRequest[] = [];
  const waiting: { count: number; resolve: () => void }[] = [];
  let answer: FakeAnswer = (response) => send(response, 200, renewedBody(requests.length + 1));

  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk: Buffer) => {
      text += chunk.toString();
    });
    request.on("end", () => {
      const received = { method: request.method, path: request.url, headers: request.headers, body: JSON.parse(text) as unknown };
      requests.push(received);
      answer(response, received);
      for (const waiter of waiting) if (requests.length >= waiter.count) waiter.resolve();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();

  return {
    address: `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`,
    requests,
    answer: (next) => {
      answer = next;
    },
    received: (count) =>
      new Promise<void>((resolve) => {
        if (requests.length >= count) resolve();
        waiting.push({ count, resolve });
      }),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
