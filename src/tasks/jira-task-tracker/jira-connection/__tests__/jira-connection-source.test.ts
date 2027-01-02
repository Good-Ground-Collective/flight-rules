import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { EnvLoader } from "../../../../shared/env.js";
import { ConfiguredJiraConnectionSource } from "../jira-connection-source.js";

const config = { jiraHost: "acme.atlassian.net", jiraEmail: "config@acme.com" };

function resolve(variables: Record<string, string>, from: Partial<typeof config> & { jiraCloudId?: string } = config) {
  return new ConfiguredJiraConnectionSource().resolve(from, new EnvLoader().load(variables));
}

describe("ConfiguredJiraConnectionSource", () => {
  it("connects with the API token and the configured site and email", () => {
    expect(resolve({ JIRA_TOKEN: "tok" })).toEqual({
      kind: "connected",
      connection: { host: "acme.atlassian.net", email: "config@acme.com", token: "tok" },
      signIn: { method: "API token", variable: "JIRA_TOKEN" },
    });
  });

  it("takes the email and host from the environment over config", () => {
    expect(
      resolve({ JIRA_TOKEN: "tok", JIRA_EMAIL: "env@acme.com", JIRA_HOST: "https://other.atlassian.net/" }),
    ).toMatchObject({ connection: { host: "other.atlassian.net", email: "env@acme.com" } });
  });

  it.each([
    ["the token", {}, config, "JIRA_TOKEN (or", "environment variable is required"],
    ["the email", { JIRA_TOKEN: "tok" }, { jiraHost: config.jiraHost }, "JIRA_EMAIL (or", "jiraEmail config is required"],
    ["the host", { JIRA_TOKEN: "tok" }, { jiraEmail: config.jiraEmail }, "JIRA_HOST (or", "jiraHost config is required"],
  ])("names %s when it is missing", (_, variables: Record<string, string>, from, name, message) => {
    const resolution = resolve(variables, from);

    expect(resolution).toMatchObject({ kind: "missing" });
    expect(resolution.kind === "missing" ? resolution.missing : []).toEqual([
      { name: expect.stringContaining(name), message: expect.stringContaining(message) },
    ]);
  });

  it("lists every missing item, token first", () => {
    const resolution = resolve({}, {});

    expect(resolution.kind === "missing" ? resolution.missing.map((item) => item.name) : []).toEqual([
      "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY)",
      "JIRA_EMAIL (or jiraEmail in the config)",
      "JIRA_HOST (or jiraHost in the config)",
    ]);
  });

  it("treats blank variables as unset", () => {
    expect(
      resolve({ JIRA_TOKEN: " ", JIRA_API_TOKEN: "alias", JIRA_EMAIL: "", JIRA_HOST: "  " }),
    ).toMatchObject({
      connection: { host: "acme.atlassian.net", email: "config@acme.com", token: "alias" },
    });
    expect(resolve({ JIRA_TOKEN: "", JIRA_API_TOKEN: " ", JIRA_API_KEY: "" })).toMatchObject({ kind: "missing" });
  });

  it("treats a blank configured email as missing", () => {
    expect(resolve({ JIRA_TOKEN: "tok" }, { ...config, jiraEmail: " " })).toMatchObject({ kind: "missing" });
  });

  it.each([
    ["JIRA_TOKEN ahead of both aliases", { JIRA_TOKEN: "first", JIRA_API_TOKEN: "second", JIRA_API_KEY: "third" }, "first"],
    ["JIRA_API_TOKEN ahead of JIRA_API_KEY", { JIRA_API_TOKEN: "second", JIRA_API_KEY: "third" }, "second"],
    ["JIRA_API_KEY on its own", { JIRA_API_KEY: "third" }, "third"],
  ])("reads %s", (_, variables: Record<string, string>, token) => {
    expect(resolve(variables)).toMatchObject({ connection: { token } });
  });

  it.each(["JIRA_TOKEN", "JIRA_API_TOKEN", "JIRA_API_KEY"])("names %s as the variable in use", (variable) => {
    expect(resolve({ [variable]: "tok" })).toMatchObject({ signIn: { method: "API token", variable } });
  });

  it("names JIRA_TOKEN for an API token whose variable was not recorded", () => {
    const env = { jiraToken: "tok", jiraEmail: "me@acme.com", jiraHost: config.jiraHost };

    expect(new ConfiguredJiraConnectionSource().resolve({}, env)).toMatchObject({
      kind: "connected",
      signIn: { method: "API token", variable: "JIRA_TOKEN" },
    });
  });

  it("names the sign-in of an incomplete setup once a token is set, and none before", () => {
    expect(resolve({ JIRA_API_KEY: "tok" }, {})).toMatchObject({ kind: "missing", signIn: { variable: "JIRA_API_KEY" } });
    expect(resolve({ JIRA_OAUTH_TOKEN: "tok" }, {})).toMatchObject({
      kind: "missing",
      signIn: { method: "OAuth token", variable: "JIRA_OAUTH_TOKEN" },
    });
    expect(resolve({}, {})).not.toHaveProperty("signIn");
  });
});

describe("ConfiguredJiraConnectionSource with JIRA_OAUTH_TOKEN", () => {
  const cloudId = "11111111-2222-4333-8444-555555555555";
  const otherCloudId = "99999999-2222-4333-8444-555555555555";
  const oauth = { JIRA_OAUTH_TOKEN: "oauth-token" };
  const apiToken = { JIRA_TOKEN: "tok", JIRA_EMAIL: "me@acme.com" };

  const accessTokenOf = (resolution: ReturnType<typeof resolve>): Promise<string> | undefined =>
    resolution.kind === "connected" && "accessToken" in resolution.connection
      ? resolution.connection.accessToken()
      : undefined;

  const messages = (resolution: ReturnType<typeof resolve>): string[] =>
    resolution.kind === "missing" ? resolution.missing.map((item) => item.message) : [];

  it("wins over the API token, and gives the token on request", async () => {
    const resolution = resolve({ ...apiToken, ...oauth, JIRA_CLOUD_ID: cloudId });

    expect(resolution).toMatchObject({ signIn: { method: "OAuth token" }, connection: { host: config.jiraHost, cloudId } });
    expect(resolution.kind === "connected" ? resolution.connection : {}).not.toHaveProperty("token");
    await expect(accessTokenOf(resolution)).resolves.toBe("oauth-token");
  });

  it("reads JIRA_OAUTH_TOKEN_FILE ahead of JIRA_OAUTH_TOKEN and the API token", async () => {
    const root = mkdtempSync(join(tmpdir(), "fr-jira-token-file-"));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const tokenFile = join(root, "token");
    writeFileSync(tokenFile, "file-token\n");

    const resolution = resolve({ ...apiToken, ...oauth, JIRA_OAUTH_TOKEN_FILE: tokenFile, JIRA_CLOUD_ID: cloudId });

    expect(resolution).toMatchObject({ signIn: { method: "OAuth token" }, connection: { cloudId } });
    await expect(accessTokenOf(resolution)).resolves.toBe("file-token");
  });

  it("does not fall back to another sign-in when the token file is bad", async () => {
    const resolution = resolve({
      ...apiToken,
      ...oauth,
      JIRA_OAUTH_TOKEN_FILE: join(tmpdir(), "fr-no-such-dir", "token"),
      JIRA_CLOUD_ID: cloudId,
    });

    expect(resolution).toMatchObject({ signIn: { method: "OAuth token" } });
    expect(resolution.kind === "connected" ? resolution.connection : {}).not.toHaveProperty("token");
    await expect(accessTokenOf(resolution)).rejects.toThrow("JIRA_OAUTH_TOKEN_FILE is missing or cannot be read");
  });

  it("names JIRA_OAUTH_TOKEN_FILE when that sign-in lacks a cloud id", () => {
    const resolution = resolve({ ...apiToken, JIRA_OAUTH_TOKEN_FILE: "made-up-path" });

    expect(messages(resolution)).toEqual([expect.stringContaining("is required with JIRA_OAUTH_TOKEN_FILE;")]);
    expect(JSON.stringify(resolution)).not.toContain("made-up-path");
  });

  it("treats a blank JIRA_OAUTH_TOKEN_FILE as unset", async () => {
    const resolution = resolve({ ...oauth, JIRA_OAUTH_TOKEN_FILE: " ", JIRA_CLOUD_ID: cloudId });

    await expect(accessTokenOf(resolution)).resolves.toBe("oauth-token");
  });

  it("takes the cloud id from JIRA_CLOUD_ID over jiraCloudId", () => {
    expect(resolve({ ...oauth, JIRA_CLOUD_ID: cloudId }, { ...config, jiraCloudId: otherCloudId })).toMatchObject({
      connection: { cloudId },
    });
    expect(resolve(oauth, { ...config, jiraCloudId: otherCloudId })).toMatchObject({
      connection: { cloudId: otherCloudId },
    });
  });

  it("trims a padded JIRA_CLOUD_ID", () => {
    expect(resolve({ ...oauth, JIRA_CLOUD_ID: ` ${cloudId}\n` })).toMatchObject({ connection: { cloudId } });
  });

  it.each([
    ["a missing cloud id", {}, "JIRA_CLOUD_ID environment variable or jiraCloudId config is required"],
    ["an invalid cloud id", { JIRA_CLOUD_ID: "acme-site" }, "is not a valid cloud id"],
  ])("says where to find the id for %s, without falling back to the API token", (_, variables: Record<string, string>, problem) => {
    const resolution = resolve({ ...apiToken, ...oauth, ...variables });

    expect(resolution.kind).toBe("missing");
    expect(messages(resolution)).toEqual([expect.stringContaining(problem)]);
    expect(messages(resolution)[0]).toContain("https://acme.atlassian.net/_edge/tenant_info");
    expect(JSON.stringify(resolution)).not.toContain("oauth-token");
  });

  it("lists the cloud id and the host when both are missing, and needs no email", () => {
    const resolution = resolve(oauth, {});

    expect(messages(resolution)).toEqual([
      expect.stringContaining("https://<host>/_edge/tenant_info"),
      expect.stringContaining("JIRA_HOST"),
    ]);
  });

  it("treats a blank JIRA_OAUTH_TOKEN as unset", () => {
    expect(resolve({ ...apiToken, JIRA_OAUTH_TOKEN: " " })).toMatchObject({ signIn: { method: "API token" } });
  });
});
