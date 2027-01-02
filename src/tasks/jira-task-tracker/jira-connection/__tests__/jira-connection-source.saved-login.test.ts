import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileJiraLoginStore } from "../../../../atlassian-sign-in/jira-login/file-jira-login-store.js";
import { DamagedJiraLoginError } from "../../../../atlassian-sign-in/jira-login/jira-login-errors.js";
import { cloudId, saveFileLogin } from "../../../../atlassian-sign-in/renewal/__tests__/saved-jira-login.js";
import { EnvLoader } from "../../../../shared/env.js";
import { JiraSiteNotInLoginError } from "../jira-connection-errors.js";
import { ConfiguredJiraConnectionSource, type JiraConnectionConfig } from "../jira-connection-source.js";

describe("ConfiguredJiraConnectionSource with a saved login", () => {
  const host = "acme.atlassian.net";
  const config: JiraConnectionConfig = { jiraHost: host };
  let home: string;
  let store: FileJiraLoginStore;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "fr-connection-login-"));
    store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(home, { recursive: true, force: true });
  });

  const resolve = (env: Record<string, string> = {}, from: JiraConnectionConfig = config) =>
    new ConfiguredJiraConnectionSource({ loginStore: store }).resolve(from, new EnvLoader().load(env));

  it("signs in with the login when no token variable is set, even beside an email and a blank token", async () => {
    await saveFileLogin(home);

    const resolution = resolve({ JIRA_EMAIL: "me@acme.com", JIRA_TOKEN: "  " });

    expect(resolution).toMatchObject({ kind: "connected", signIn: { method: "saved login" }, connection: { host, cloudId } });
    const connection = resolution.kind === "connected" ? resolution.connection : undefined;
    await expect(connection && "accessToken" in connection ? connection.accessToken() : undefined).resolves.toBe("access-1");
  });

  it.each([
    ["JIRA_OAUTH_TOKEN_FILE", "OAuth token"],
    ["JIRA_OAUTH_TOKEN", "OAuth token"],
    ["JIRA_TOKEN", "API token"],
    ["JIRA_API_TOKEN", "API token"],
    ["JIRA_API_KEY", "API token"],
  ])("puts %s ahead of the login, and does not read it", async (variable, method) => {
    await saveFileLogin(home);
    const read = vi.spyOn(store, "readSync");

    const resolution = resolve({ [variable]: "made-up", JIRA_EMAIL: "me@acme.com", JIRA_CLOUD_ID: cloudId });

    expect(resolution).toMatchObject({ kind: "connected", signIn: { method, variable } });
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ["an API token without an email", "JIRA_TOKEN", "JIRA_EMAIL (or jiraEmail in the config)"],
    ["an OAuth token without a cloud id", "JIRA_OAUTH_TOKEN", "JIRA_CLOUD_ID (or jiraCloudId in the config)"],
  ])("does not fall back to the login for %s", async (_, variable, missing) => {
    await saveFileLogin(home);
    const read = vi.spyOn(store, "readSync");

    expect(resolve({ [variable]: "made-up" })).toMatchObject({ kind: "missing", missing: [{ name: missing }] });
    expect(read).not.toHaveBeenCalled();
  });

  it("matches the configured host without regard to case", async () => {
    await saveFileLogin(home, { host: "Acme.Atlassian.net" });

    expect(resolve({}, { jiraHost: "ACME.atlassian.NET" })).toMatchObject({ kind: "connected" });
  });

  it("names the configured site and the covered one when the login does not cover the site", async () => {
    await saveFileLogin(home, { host: "other.atlassian.net" });

    expect(() => resolve()).toThrow(JiraSiteNotInLoginError);
    expect(() => resolve()).toThrow(
      "The saved Jira login does not cover the configured site acme.atlassian.net; it covers other.atlassian.net. Run `flight-rules auth login jira` and approve the configured site, or correct jiraHost (or JIRA_HOST).",
    );
  });

  it("takes the cloud id from the login, whatever the config and environment say", async () => {
    await saveFileLogin(home);
    const ignored = "99999999-2222-3333-4444-555555555555";

    const resolution = resolve({ JIRA_CLOUD_ID: ignored }, { ...config, jiraCloudId: ignored });

    expect(resolution).toMatchObject({ connection: { cloudId } });
  });

  it("asks for the host when none is configured", async () => {
    await saveFileLogin(home);

    expect(resolve({}, {})).toMatchObject({
      kind: "missing",
      signIn: { method: "saved login" },
      missing: [{ name: "JIRA_HOST (or jiraHost in the config)" }],
    });
  });

  it.each([
    ["a listed Confluence scope", "read:jira-work write:comment:confluence", true],
    ["Jira scopes alone", "read:jira-work offline_access", false],
    ["an unrelated Confluence scope", "read:jira-work read:confluence-user", false],
  ])("says whether Confluence was approved for a login with %s", async (_, scope, confluenceApproved) => {
    await saveFileLogin(home, { scope });

    expect(resolve()).toMatchObject({ connection: { confluenceApproved } });
  });

  it("mentions signing in when nobody has", () => {
    expect(resolve()).toMatchObject({
      kind: "missing",
      missing: [
        {
          message:
            "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY) environment variable is required, or sign in with `flight-rules auth login jira`",
        },
        { name: "JIRA_EMAIL (or jiraEmail in the config)" },
      ],
    });
  });

  it("reports a damaged login file only when the login would be used", async () => {
    writeFileSync(await saveFileLogin(home), "not a login");

    expect(() => resolve()).toThrow(DamagedJiraLoginError);
    expect(resolve({ JIRA_TOKEN: "made-up" })).toMatchObject({ kind: "missing" });
  });

  it("leaves the login alone without a login store", async () => {
    await saveFileLogin(home);

    const resolution = new ConfiguredJiraConnectionSource().resolve(config, new EnvLoader().load({}));

    expect(resolution).toMatchObject({
      kind: "missing",
      missing: [{ message: "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY) environment variable is required" }, {}],
    });
  });
});
