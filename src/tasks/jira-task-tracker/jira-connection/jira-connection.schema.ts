import { z } from "zod";
import { JiraCloudIdSchema } from "../jira-cloud-id.schema.js";

export const ApiTokenJiraConnectionSchema = z.strictObject({
  host: z.string(),
  email: z.string(),
  token: z.string(),
});

export const OAuthJiraConnectionSchema = z.strictObject({
  host: z.string(),
  cloudId: JiraCloudIdSchema,
  accessToken: z
    .custom<(refused?: string) => Promise<string>>((value) => typeof value === "function")
    .describe(
      "Gives the current access token. It is handed the token Jira refused, so that a source which renews tokens knows it must.",
    ),
  confluenceApproved: z
    .boolean()
    .optional()
    .describe("False when the sign-in is known not to cover Confluence, which is then sent nothing; omitted when unknown"),
});

/**
 * Lets an object through only while it carries no access token. An object that does is an OAuth
 * sign-in, so an incomplete one is refused and never read as an API token.
 */
export const NoAccessTokenSchema = z.looseObject({ accessToken: z.undefined().optional() });

/**
 * A connection read out of a wider object, where other keys are dropped. It is OAuth whenever there
 * is an access token, and an API token otherwise.
 */
export const JiraConnectionPropsSchema = z.union([
  z.object(OAuthJiraConnectionSchema.shape),
  NoAccessTokenSchema.pipe(z.object(ApiTokenJiraConnectionSchema.shape)),
]);

export type ApiTokenJiraConnection = z.infer<typeof ApiTokenJiraConnectionSchema>;
export type OAuthJiraConnection = z.infer<typeof OAuthJiraConnectionSchema>;

/** How to reach a Jira site. */
export type JiraConnection = ApiTokenJiraConnection | OAuthJiraConnection;
