import { z } from "zod";

export const ApiTokenJiraConnectionSchema = z.strictObject({
  host: z.string(),
  email: z.string(),
  token: z.string(),
});

export const OAuthJiraConnectionSchema = z.strictObject({
  host: z.string(),
  cloudId: z.guid(),
  accessToken: z
    .custom<(refused?: string) => Promise<string>>((value) => typeof value === "function")
    .describe(
      "Gives the current access token. It is handed the token Jira refused, so that a source which renews tokens knows it must.",
    ),
});

/** A connection read out of a wider object: OAuth when it is complete, and other keys are dropped. */
export const JiraConnectionPropsSchema = z.union([
  z.object(OAuthJiraConnectionSchema.shape),
  z.object(ApiTokenJiraConnectionSchema.shape),
]);

export type ApiTokenJiraConnection = z.infer<typeof ApiTokenJiraConnectionSchema>;
export type OAuthJiraConnection = z.infer<typeof OAuthJiraConnectionSchema>;

/** How to reach a Jira site. */
export type JiraConnection = ApiTokenJiraConnection | OAuthJiraConnection;
