import { z } from "zod";
import { FileJiraLoginStorePropsSchema } from "../jira-login/file-jira-login-store.schema.js";
import { ServiceAddressSchema } from "../service-address.schema.js";

export const LoopbackBrowserSignInPropsSchema = FileJiraLoginStorePropsSchema.extend({
  serviceUrl: ServiceAddressSchema.default("https://dash.doublel.studio/mc/oauth/flight-rules/atlassian").describe(
    "The sign-in service; never taken from a config or the environment",
  ),
  sitesUrl: ServiceAddressSchema.default("https://api.atlassian.com/oauth/token/accessible-resources").describe(
    "Where Atlassian lists the sites an access token reaches",
  ),
  waitMs: z.int().positive().default(600_000).describe("How long the browser's answer is waited for"),
  requestTimeoutMs: z.int().positive().max(60_000).default(30_000).describe("How long each request is waited for"),
  lockWaitMs: z
    .int()
    .positive()
    .default(30_000)
    .describe("How long to wait for the login lock: longer than a renewal, or than breaking a dead lock"),
});

export type LoopbackBrowserSignInProps = z.input<typeof LoopbackBrowserSignInPropsSchema>;
