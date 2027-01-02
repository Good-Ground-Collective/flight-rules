import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renewedBody,
  send,
  startFakeSignInService,
  type FakeSignInService,
} from "../../../atlassian-sign-in/renewal/__tests__/fake-sign-in-service.js";
import { ChangedJiraLoginError } from "../../../atlassian-sign-in/renewal/renewal-errors.js";
import { saveFileLogin } from "../../../atlassian-sign-in/renewal/__tests__/saved-jira-login.js";
import { FileJiraLoginStore } from "../../../atlassian-sign-in/jira-login/file-jira-login-store.js";
import { ConfiguredJiraConnectionSource } from "../../jira-task-tracker/jira-connection/jira-connection-source.js";
import { JiraTaskTracker } from "../../jira-task-tracker/jira-task-tracker.js";
import { EnvLoader } from "../../../shared/env.js";
import { NodeRepositoryReadiness } from "../repository-readiness.js";
import { config, directory, inputs, removeDirectories } from "./readiness-fixtures.js";

describe("Jira readiness with the saved login", () => {
  const jiraConfig = { ...config, tracker: "jira" as const, jiraHost: "acme.atlassian.net", jiraProject: "PRJ", defaultLabels: [] };
  const realFetch = globalThis.fetch;
  let home: string;
  let service: FakeSignInService;
  let toAtlassian: string[];

  beforeEach(async () => {
    home = directory();
    service = await startFakeSignInService();
    toAtlassian = [];
    vi.stubGlobal("fetch", (url: string, request: RequestInit) => {
      if (url.startsWith("http://127.0.0.1")) return realFetch(url, request);
      toAtlassian.push(url);
      return Promise.resolve(Response.json({}));
    });
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await service.close();
    removeDirectories();
  });

  function connections() {
    return new ConfiguredJiraConnectionSource({
      loginStore: new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" }),
    });
  }

  function inspect(timeoutMs?: number) {
    const source = connections();
    const tracker = () => {
      const resolution = source.resolve(jiraConfig, new EnvLoader().load({}));
      if (resolution.kind === "missing") throw new Error(resolution.missing[0].message);
      return new JiraTaskTracker({ ...resolution.connection, project: "PRJ" });
    };
    return new NodeRepositoryReadiness({
      cwd: directory(),
      env: {},
      jiraConnections: source,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    }).inspect({ ...inputs(), config: () => jiraConfig, tracker });
  }

  const named = (report: Awaited<ReturnType<typeof inspect>>, name: string) =>
    report.checks.find((check) => check.name === name);

  it("does not use the login by default", async () => {
    await saveFileLogin(home);

    const report = await new NodeRepositoryReadiness({ cwd: directory(), env: { FLIGHT_RULES_HOME: home } }).inspect({
      ...inputs(),
      config: () => jiraConfig,
    });

    expect(named(report, "credentials")?.detail).toBe(
      "not set: JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY), JIRA_EMAIL (or jiraEmail in the config)",
    );
  });

  it("names both ways when nobody is signed in", async () => {
    const report = await inspect();

    expect(named(report, "credentials")?.detail).toBe(
      "not set: JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY), JIRA_EMAIL (or jiraEmail in the config); " +
        "`flight-rules auth login jira` can be used in place of the token and the email",
    );
  });

  it("does not offer the login when a token is set and the email is missing", async () => {
    const report = await new NodeRepositoryReadiness({
      cwd: directory(),
      env: { JIRA_TOKEN: "an-api-value" },
      jiraConnections: connections(),
    }).inspect({ ...inputs(), config: () => jiraConfig });

    expect(named(report, "credentials")?.detail).toBe(
      "not set: JIRA_EMAIL (or jiraEmail in the config) — Jira sign-in: API token, from JIRA_TOKEN",
    );
  });

  it("accepts the login, and does not compare its cloud id with the site's", async () => {
    await saveFileLogin(home);

    const report = await inspect();

    expect(named(report, "credentials")).toMatchObject({ ok: true, detail: "present — Jira sign-in: saved login" });
    expect(named(report, "reachable")?.ok).toBe(true);
    expect(toAtlassian).toEqual([expect.stringMatching(/\/rest\/api\/3\/myself$/)]);
  });

  it("renews before the tracker's timer starts, so that a renewal slower than the timer passes", async () => {
    await saveFileLogin(home, { service: service.address, minutesLeft: -1 });
    service.answer((response) => void setTimeout(() => send(response, 200, renewedBody(2)), 400));

    const report = await inspect(100);

    expect(named(report, "reachable")?.ok).toBe(true);
    expect(service.requests).toHaveLength(1);
  });

  it("reports why an ended login gives no token, without asking the tracker", async () => {
    await saveFileLogin(home, { service: service.address, minutesLeft: -1 });
    service.answer((response) => send(response, 401, {}));

    const report = await inspect();

    expect(named(report, "reachable")).toMatchObject({
      ok: false,
      code: "AUTHENTICATION",
      detail: "The Jira login has ended. Sign in again with `flight-rules auth login jira`.",
    });
    expect(service.requests).toHaveLength(1);
    expect(toAtlassian).toEqual([]);
  });

  it("reports a sign-in service outage as a network failure, without asking the tracker", async () => {
    await saveFileLogin(home, { service: service.address, minutesLeft: -1 });
    service.answer((response) => send(response, 503, {}));

    const report = await inspect();

    expect(named(report, "reachable")).toMatchObject({ ok: false, code: "NETWORK" });
    expect(toAtlassian).toEqual([]);
  });

  it("reports a login changed during its renewal as unknown, without asking the tracker", async () => {
    const connection = {
      host: "acme.atlassian.net",
      cloudId: "11111111-2222-3333-4444-555555555555",
      accessToken: () => Promise.reject(new ChangedJiraLoginError()),
    };
    const ping = vi.fn();

    const report = await new NodeRepositoryReadiness({
      cwd: directory(),
      env: {},
      jiraConnections: { resolve: () => ({ kind: "connected", connection, signIn: { method: "saved login" } }) },
    }).inspect({ ...inputs(), config: () => jiraConfig, tracker: () => ({ ...inputs().tracker(), ping }) });

    expect(named(report, "reachable")).toMatchObject({ ok: false, code: "UNKNOWN" });
    expect(ping).not.toHaveBeenCalled();
    expect(toAtlassian).toEqual([]);
  });

  it("gives the site that the login does not cover as the credentials problem", async () => {
    await saveFileLogin(home, { host: "other.atlassian.net" });

    const report = await inspect();

    expect(named(report, "credentials")?.detail).toContain(
      "does not cover the configured site acme.atlassian.net; it covers other.atlassian.net",
    );
  });
});
