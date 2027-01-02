import { z } from "zod";

export const ApiTokenJiraConnectionSchema = z.strictObject({
  host: z.string(),
  email: z.string(),
  token: z.string(),
});

const OAuthJiraConnectionSchema = z.strictObject({
  host: z.string(),
  cloudId: z.string(),
  accessToken: z
    .custom<() => Promise<string>>((value) => typeof value === "function")
    .describe("Read on each use, because the token can change while the process runs."),
});

/** How to reach a Jira site. Only the OAuth form has `accessToken`, which is how the two are told apart. */
export const JiraConnectionSchema = z.union([ApiTokenJiraConnectionSchema, OAuthJiraConnectionSchema]);
export type JiraConnection = z.infer<typeof JiraConnectionSchema>;
export type ApiTokenJiraConnection = z.infer<typeof ApiTokenJiraConnectionSchema>;
export type OAuthJiraConnection = z.infer<typeof OAuthJiraConnectionSchema>;
