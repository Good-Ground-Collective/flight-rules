import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Octokit } from "@octokit/rest";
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
          res.end(JSON.stringify({ data: { viewer: { login: "app" } } }));
          return;
        }
        res.statusCode = req.method === "POST" ? 201 : 200;
        res.end(JSON.stringify(req.method === "GET" && req.url?.includes("/labels") ? [] : issue));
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

  it("sends the installation token on GET, POST and PATCH REST calls", async () => {
    const tracker = appTracker(["ghs_a", "ghs_a", "ghs_a"], { count: 0 });
    const octokit = (tracker as unknown as { octokit: Octokit }).octokit;

    await octokit.rest.issues.get({ owner: "o", repo: "r", issue_number: 7 });
    await octokit.rest.issues.create({ owner: "o", repo: "r", title: "t" });
    await octokit.rest.issues.update({ owner: "o", repo: "r", issue_number: 7, state: "closed" });

    expect(seen.map((s) => s.method)).toEqual(["GET", "POST", "PATCH"]);
    expect(seen.map((s) => s.authorization)).toEqual(["token ghs_a", "token ghs_a", "token ghs_a"]);
  });

  it("evicts the token after a 401 and retries with the fresh token", async () => {
    const evicted = { count: 0 };
    const tracker = appTracker(["stale", "fresh"], evicted);
    const octokit = (tracker as unknown as { octokit: Octokit }).octokit;
    unauthorizedFirst = true;

    await octokit.rest.issues.get({ owner: "o", repo: "r", issue_number: 7 });

    expect(evicted.count).toBe(1);
    expect(seen.map((s) => s.authorization)).toEqual(["token stale", "token fresh"]);
  });

  it("sends the installation token on GraphQL calls", async () => {
    const tracker = appTracker(["ghs_g"], { count: 0 });
    const gql = (tracker as unknown as { gql: (q: string) => Promise<unknown> }).gql;

    await gql("{ viewer { login } }");

    expect(seen).toEqual([{ method: "POST", url: "/graphql", authorization: "token ghs_g" }]);
  });

  it("keeps the string token path unchanged", async () => {
    const tracker = new GitHubTaskTracker({ token: "ghp_plain", owner: "o", repo: "r", baseUrl });
    const octokit = (tracker as unknown as { octokit: Octokit }).octokit;

    await octokit.rest.issues.get({ owner: "o", repo: "r", issue_number: 7 });

    expect(seen[0]?.authorization).toBe("token ghp_plain");
  });
});
