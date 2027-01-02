import { z } from "zod";
import type { JiraLoginStore } from "../jira-login/jira-login-store.js";

export const SavedLoginJiraAccessTokenSourcePropsSchema = z.object({
  store: z
    .custom<JiraLoginStore>((value) => typeof value === "object" && value !== null)
    .describe("Where the login is read from and saved to"),
});

export type SavedLoginJiraAccessTokenSourceProps = z.input<typeof SavedLoginJiraAccessTokenSourcePropsSchema>;
