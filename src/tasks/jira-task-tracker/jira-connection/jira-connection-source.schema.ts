import { z } from "zod";
import type { JiraLoginStore } from "../../../atlassian-sign-in/jira-login/jira-login-store.js";

export const JiraConnectionSourcePropsSchema = z.object({
  loginStore: z
    .custom<JiraLoginStore>((value) => typeof value === "object" && value !== null)
    .optional()
    .describe("Where the saved Jira login is kept; omitted leaves the login unused"),
});

export type JiraConnectionSourceProps = z.input<typeof JiraConnectionSourcePropsSchema>;
