import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NodeRepositoryReadiness } from "../repository-readiness.js";
import { config, directory, inputs, removeDirectories } from "./readiness-fixtures.js";

afterEach(() => {
  vi.restoreAllMocks();
  removeDirectories();
});

describe("Jira token file readiness", () => {
  async function entriesFor(tracker: "jira" | "github", tokenFile: string | undefined) {
    const report = await new NodeRepositoryReadiness({
      cwd: directory(),
      env: { JIRA_OAUTH_TOKEN_FILE: tokenFile },
    }).inspect({ ...inputs(), config: () => ({ ...config, tracker, defaultLabels: [] }) });
    return report.checks.filter((check) => check.name === "jira:token-file-mode");
  }

  function openTokenFile(): string {
    const tokenFile = join(directory(), "token");
    writeFileSync(tokenFile, "token\n");
    chmodSync(tokenFile, 0o644);
    return tokenFile;
  }

  it("adds one advisory entry for a Jira tracker with a token file", async () => {
    expect(await entriesFor("jira", openTokenFile())).toEqual([
      expect.objectContaining({ ok: false, required: false, code: "PERMISSION_DENIED" }),
    ]);
  });

  it.each([
    ["no variable", undefined],
    ["a blank variable", "  "],
  ])("adds no entry for %s", async (_, tokenFile) => {
    expect(await entriesFor("jira", tokenFile)).toEqual([]);
  });

  it("adds no entry for a GitHub tracker", async () => {
    expect(await entriesFor("github", openTokenFile())).toEqual([]);
  });
});

describe("Jira sign-in readiness", () => {
  const cloudId = "11111111-2222-4333-8444-555555555555";
  const site = "acme.atlassian.net";
  const tenantInfo = `https://${site}/_edge/tenant_info`;

  function answerTenantInfo(answer: () => Promise<Response>) {
    const fake = vi.fn((url: string) =>
      url === tenantInfo ? answer() : Promise.reject(new Error(`unexpected request to ${url}`)),
    );
    vi.stubGlobal("fetch", fake);
    return fake;
  }

  function tokenFileHolding(token: string): string {
    const tokenFile = join(directory(), "secret-file");
    writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
    return tokenFile;
  }

  function inspect(env: Record<string, string | undefined>, request = inputs()) {
    return new NodeRepositoryReadiness({ cwd: directory(), env }).inspect({
      ...request,
      config: () => ({ ...config, tracker: "jira" as const, jiraHost: site, jiraEmail: "me@example.test", defaultLabels: [] }),
    });
  }

  function refusing(error: () => Error) {
    const request = inputs();
    vi.spyOn(request.tracker(), "ping").mockImplementation(() => Promise.reject(error()));
    return request;
  }

  beforeEach(() => {
    answerTenantInfo(() => Promise.resolve(Response.json({ cloudId })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["JIRA_TOKEN", "API token"],
    ["JIRA_API_TOKEN", "API token"],
    ["JIRA_API_KEY", "API token"],
    ["JIRA_OAUTH_TOKEN", "OAuth token"],
    ["JIRA_OAUTH_TOKEN_FILE", "OAuth token"],
  ])("names the sign-in held in %s without its value", async (variable, method) => {
    const value = variable === "JIRA_OAUTH_TOKEN_FILE" ? tokenFileHolding("made-up-value") : "made-up-value";
    const report = await inspect({ [variable]: value, JIRA_CLOUD_ID: cloudId });

    expect(report.checks.find((check) => check.name === "credentials")?.detail).toBe(
      `present — Jira sign-in: ${method}, from ${variable}`,
    );
    expect(JSON.stringify(report)).not.toContain("made-up-value");
  });

  it("names the sign-in beside what it lacks", async () => {
    const report = await inspect({ JIRA_OAUTH_TOKEN: "made-up-value" });

    expect(report.checks.find((check) => check.name === "credentials")?.detail).toBe(
      "not set: JIRA_CLOUD_ID (or jiraCloudId in the config) — Jira sign-in: OAuth token, from JIRA_OAUTH_TOKEN",
    );
  });

  it("hides a token read from a file, before and after it is renewed, when Jira repeats it", async () => {
    const tokenFile = tokenFileHolding("made-up,first");
    const request = refusing(() => {
      writeFileSync(tokenFile, "made-up-second\n");
      return new Error("rejected made-up,first then made-up-second, sent as Bearer made-up,first");
    });
    const report = await inspect({ JIRA_OAUTH_TOKEN_FILE: tokenFile, JIRA_CLOUD_ID: cloudId }, request);

    expect(report.checks.find((check) => check.name === "reachable")?.detail).toBe(
      "rejected [REDACTED] then [REDACTED], sent as Bearer [REDACTED]",
    );
    expect(JSON.stringify(report)).not.toMatch(/made-up|first|second/);
  });

  it("advises on both an expired token and missing scopes for a 401 under OAuth", async () => {
    const request = refusing(() => Object.assign(new Error("Unauthorized"), { status: 401 }));
    const report = await inspect({ JIRA_OAUTH_TOKEN: "made-up-value", JIRA_CLOUD_ID: cloudId }, request);

    const remedy = report.checks.find((check) => check.name === "reachable")?.remedy;
    expect(remedy).toMatch(/expired/);
    expect(remedy).toMatch(/scope/);
  });

  it("keeps the general advice for a 401 under an API token", async () => {
    const request = refusing(() => Object.assign(new Error("Unauthorized"), { status: 401 }));
    const report = await inspect({ JIRA_TOKEN: "made-up-value" }, request);

    expect(report.checks.find((check) => check.name === "reachable")?.remedy).not.toMatch(/scope/);
  });

  it("warns without failing when the cloud id belongs to another site", async () => {
    answerTenantInfo(() => Promise.resolve(Response.json({ cloudId: "99999999-2222-4333-8444-555555555555" })));
    const report = await inspect({ JIRA_OAUTH_TOKEN: "made-up-value", JIRA_CLOUD_ID: cloudId });

    expect(report.checks.find((check) => check.name === "jira:cloud-id")).toMatchObject({
      ok: false,
      required: false,
      detail: `the cloud id belongs to another site than ${site}`,
    });
    expect(report.ok).toBe(true);
  });

  it("pings the tracker while the site has yet to say its cloud id", async () => {
    let answer: (response: Response) => void = () => {};
    const stalled = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    answerTenantInfo(() => stalled);
    const request = inputs();
    const pending = inspect({ JIRA_OAUTH_TOKEN: "made-up-value", JIRA_CLOUD_ID: cloudId }, request);

    await vi.waitFor(() => expect(request.tracker().ping).toHaveBeenCalled());
    answer(Response.json({ cloudId }));
    const report = await pending;

    expect(report.checks.map((check) => check.name)).toEqual([
      "config",
      "credentials",
      "jira:cloud-id",
      "reachable",
      "qa-instructions",
      "github:sign-in",
    ]);
    expect(report.checks.find((check) => check.name === "reachable")?.ok).toBe(true);
  });

  it("asks the site nothing under an API token", async () => {
    const fake = answerTenantInfo(() => Promise.resolve(Response.json({ cloudId })));
    const report = await inspect({ JIRA_TOKEN: "made-up-value" });

    expect(fake).not.toHaveBeenCalled();
    expect(report.checks.map((check) => check.name)).not.toContain("jira:cloud-id");
  });
});
