import { describe, expect, it } from "vitest";
import { JiraConnectionPropsSchema } from "../jira-connection.schema.js";

const host = "acme.atlassian.net";
const apiToken = { host, email: "me@acme.com", token: "tok" };
const oauth = { host, cloudId: "11111111-2222-4333-8444-555555555555", accessToken: () => Promise.resolve("t") };

describe("JiraConnectionPropsSchema", () => {
  it("reads a complete OAuth sign-in as OAuth and drops the API token", () => {
    expect(JiraConnectionPropsSchema.parse({ ...apiToken, ...oauth, project: "PROJ" })).toEqual(oauth);
  });

  it("reads an API token out of a wider object", () => {
    expect(JiraConnectionPropsSchema.parse({ ...apiToken, project: "PROJ", accessToken: undefined })).toEqual(apiToken);
  });

  it.each([
    ["an invalid cloud id", { cloudId: "acme-site" }],
    ["no cloud id", {}],
  ])("rejects an access token with %s, even beside an API token", (_, cloud) => {
    const config = { ...apiToken, accessToken: oauth.accessToken, ...cloud };

    expect(() => JiraConnectionPropsSchema.parse(config)).toThrow();
  });
});
