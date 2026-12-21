import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitHubTaskTracker } from "../github-task-tracker.js";

interface Seen {
  method: string;
  url: string;
  authorization: string | undefined;
}

describe("GitHubTaskTracker authorization on the wire", () => {
  let server: Server;
  let baseUrl: string;
  let seen: Seen[];
  let unauthorizedFirst: boolean;

  const issue = {
    number: 7,
    state: "open",
    title: "t",
    body: "b",
    labels: [{ name: "status:todo" }],
    updated_at: "2026-01-01T00:00:00Z",
    html_url: "http://x",
  };

  const epicPage = {
    data: {
      repository: {
        issue: {
          title: "e",
          state: "OPEN",
          subIssues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
        },
      },
    },
  };

  beforeEach(async () => {
    seen = [];
    unauthorizedFirst = false;
    server = createServer((req: IncomingMessage, res) => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", authorization: req.headers.authorization });
      req.resume();
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        if (unauthorizedFirst) {
          unauthorizedFirst = false;
          res.statusCode = 401;
          res.end(JSON.stringify({ message: "Requires authentication" }));
          return;
        }
        if (req.url === "/graphql") {
          res.end(JSON.stringify(epicPage));
          return;
        }
        res.statusCode = req.method === "POST" ? 201 : 200;
        const listing = req.method === "GET" && /\/(comments|labels|dependencies)/.test(req.url ?? "");
        res.end(JSON.stringify(listing ? [] : issue));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function appTracker(tokens: string[], evicted: { count: number }): GitHubTaskTracker {
    return new GitHubTaskTracker({
      token: async () => tokens.shift() ?? "none",
      evictToken: () => {
        evicted.count += 1;
      },
      owner: "o",
      repo: "r",
      baseUrl,
    });
  }

  function constantTracker(): GitHubTaskTracker {
    return new GitHubTaskTracker({ token: async () => "ghs_a", owner: "o", repo: "r", baseUrl });
  }

  function authorizationsFor(method: string): Array<string | undefined> {
    return seen.filter((s) => s.method === method).map((s) => s.authorization);
  }

  it("sends the installation token on a GET", async () => {
    await constantTracker().getTicket("7");

    const gets = authorizationsFor("GET");
    expect(gets.length).toBeGreaterThan(0);
    expect(gets.every((authorization) => authorization === "token ghs_a")).toBe(true);
  });

  it("sends the installation token on a POST", async () => {
    await constantTracker().createTicket({ title: "t", body: "b", labels: [] });

    expect(authorizationsFor("POST")).toEqual(["token ghs_a"]);
  });

  it("sends the installation token on a PATCH", async () => {
    await constantTracker().updateTicketDescription("7", { body: "new" });

    expect(authorizationsFor("PATCH")).toEqual(["token ghs_a"]);
    expect(seen.every((s) => s.authorization === "token ghs_a")).toBe(true);
  });

  it("evicts the token after a 401 and retries with the fresh token", async () => {
    const evicted = { count: 0 };
    const tracker = appTracker(["stale", "fresh"], evicted);
    unauthorizedFirst = true;

    await tracker.getTicketStatus("7");

    expect(evicted.count).toBe(1);
    expect(seen.map((s) => s.authorization)).toEqual(["token stale", "token fresh"]);
  });

  it("sends the installation token on a GraphQL read", async () => {
    await constantTracker().getEpicProgress("7");

    expect(seen).toEqual([{ method: "POST", url: "/graphql", authorization: "token ghs_a" }]);
  });

  it("keeps the string token path unchanged", async () => {
    const tracker = new GitHubTaskTracker({ token: "ghp_plain", owner: "o", repo: "r", baseUrl });

    await tracker.getTicketStatus("7");

    expect(seen[0]?.authorization).toBe("token ghp_plain");
  });
});
