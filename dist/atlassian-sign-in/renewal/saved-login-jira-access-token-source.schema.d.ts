import { z } from "zod";
import type { JiraLoginStore } from "../jira-login/jira-login-store.js";
export declare const SavedLoginJiraAccessTokenSourcePropsSchema: z.ZodObject<{
    store: z.ZodCustom<JiraLoginStore, JiraLoginStore>;
}, z.core.$strip>;
export type SavedLoginJiraAccessTokenSourceProps = z.input<typeof SavedLoginJiraAccessTokenSourcePropsSchema>;
