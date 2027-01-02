import { z } from "zod";

export const JiraTokenFileCheckPropsSchema = z.object({
  tokenFile: z.string().min(1).describe("The file JIRA_OAUTH_TOKEN_FILE names."),
});

export type JiraTokenFileCheckProps = z.input<typeof JiraTokenFileCheckPropsSchema>;
