import { describe, expect, it } from "vitest";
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
      signIn: "API token",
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
});

describe("ConfiguredJiraConnectionSource with JIRA_OAUTH_TOKEN", () => {
  const cloudId = "11111111-2222-4333-8444-555555555555";
  const otherCloudId = "99999999-2222-4333-8444-555555555555";
  const oauth = { JIRA_OAUTH_TOKEN: "oauth-token" };
  const apiToken = { JIRA_TOKEN: "tok", JIRA_EMAIL: "me@acme.com" };

  const messages = (resolution: ReturnType<typeof resolve>): string[] =>
    resolution.kind === "missing" ? resolution.missing.map((item) => item.message) : [];

  it("wins over the API token, and gives the token on request", async () => {
    const resolution = resolve({ ...apiToken, ...oauth, JIRA_CLOUD_ID: cloudId });

    expect(resolution).toMatchObject({ signIn: "OAuth token", connection: { host: config.jiraHost, cloudId } });
    const connection = resolution.kind === "connected" ? resolution.connection : undefined;
    expect(connection).not.toHaveProperty("token");
    await expect(connection && "accessToken" in connection ? connection.accessToken() : undefined).resolves.toBe(
      "oauth-token",
    );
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
    expect(resolve({ ...apiToken, JIRA_OAUTH_TOKEN: " " })).toMatchObject({ signIn: "API token" });
  });
});
