import { describe, expect, expectTypeOf, it } from "vitest";
import { ZodError, type z } from "zod";
import type { JiraOAuthTrackerConfig, JiraTrackerConfig } from "../jira-interfaces.js";
import {
  JiraTaskTrackerPropsSchema,
  type ApiTokenJiraTaskTrackerPropsSchema,
  type OAuthJiraTaskTrackerPropsSchema,
} from "../jira-task-tracker-props.schema.js";
import { JiraTaskTracker } from "../jira-task-tracker.js";

/**
 * Guards the hand-written tracker config types against drifting from the schemas that parse them,
 * comparing each key's optionality and value type. Zod adds `| undefined` to optional keys, so that
 * is ignored there.
 */
type PropertyContracts<T> = {
  [K in keyof T]-?: Pick<T, K> extends Required<Pick<T, K>>
    ? ["required", T[K]]
    : ["optional", Exclude<T[K], undefined>];
};

describe("JiraTaskTrackerPropsSchema", () => {
  it("accepts exactly what JiraTrackerConfig declares", () => {
    expectTypeOf<
      PropertyContracts<z.infer<typeof ApiTokenJiraTaskTrackerPropsSchema>>
    >().toEqualTypeOf<PropertyContracts<JiraTrackerConfig>>();
  });

  it("accepts exactly what JiraOAuthTrackerConfig declares", () => {
    expectTypeOf<
      PropertyContracts<z.infer<typeof OAuthJiraTaskTrackerPropsSchema>>
    >().toEqualTypeOf<PropertyContracts<JiraOAuthTrackerConfig>>();
  });
});

describe("JiraTaskTracker construction", () => {
  const site = { host: "acme.atlassian.net", project: "PROJ" };
  const apiToken = { email: "me@acme.com", token: "tok" };
  const oauth = { cloudId: "11111111-2222-4333-8444-555555555555", accessToken: () => Promise.resolve("t") };

  it.each([
    ["an API token", { ...site, ...apiToken }],
    ["an OAuth token", { ...site, ...oauth }],
  ])("accepts %s", (_, config) => {
    expect(() => new JiraTaskTracker(config)).not.toThrow();
  });

  it("prefers a complete OAuth sign-in and drops the API token", () => {
    expect(JiraTaskTrackerPropsSchema.parse({ ...site, ...apiToken, ...oauth })).not.toHaveProperty("token");
  });

  it.each([
    ["an invalid cloud id", { cloudId: "acme-site" }],
    ["no cloud id", {}],
  ])("rejects an access token beside a complete API token with %s", (_, cloud) => {
    const config = { ...site, ...apiToken, accessToken: oauth.accessToken, ...cloud };

    expect(() => JiraTaskTrackerPropsSchema.parse(config)).toThrow();
  });

  it.each([
    ["an empty default reporter", ""],
    ["a whitespace-only default reporter", "  "],
  ])("refuses %s", (_, defaultReporter) => {
    expect(() => new JiraTaskTracker({ ...site, ...apiToken, defaultReporter })).toThrow(ZodError);
  });

  it("reads an API token out of a wider object", () => {
    expect(JiraTaskTrackerPropsSchema.parse({ ...site, ...apiToken, extra: true })).toEqual({ ...site, ...apiToken });
  });

  it.each([
    ["an email with an access token and no cloud id", { ...site, email: apiToken.email, accessToken: oauth.accessToken }],
    ["a cloud id with an API token and no email", { ...site, token: apiToken.token, cloudId: oauth.cloudId }],
  ])("rejects %s", (_, config) => {
    expect(() => JiraTaskTrackerPropsSchema.parse(config)).toThrow();
  });
});
