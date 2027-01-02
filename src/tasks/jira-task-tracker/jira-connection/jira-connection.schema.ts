import { z } from "zod";

export const ApiTokenJiraConnectionSchema = z.strictObject({
  host: z.string(),
  email: z.string(),
  token: z.string(),
});

/** How to reach a Jira site. */
export type JiraConnection = z.infer<typeof ApiTokenJiraConnectionSchema>;
