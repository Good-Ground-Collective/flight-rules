import { describe, expect, it } from "vitest";
import { EnvLoader } from "../../../../shared/env.js";
import { ConfiguredJiraConnectionSource } from "../jira-connection-source.js";

const config = { jiraHost: "acme.atlassian.net", jiraEmail: "config@acme.com" };

function resolve(variables: Record<string, string>, from: Partial<typeof config> = config) {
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
