import { z } from "zod";
import type { JiraLoginStore } from "../../../atlassian-sign-in/jira-login/jira-login-store.js";
export declare const JiraConnectionSourcePropsSchema: z.ZodObject<{
    loginStore: z.ZodOptional<z.ZodCustom<JiraLoginStore, JiraLoginStore>>;
}, z.core.$strip>;
export type JiraConnectionSourceProps = z.input<typeof JiraConnectionSourcePropsSchema>;
