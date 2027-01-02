import { z } from "zod";
import type { JiraLoginStore } from "../../../jira-login/jira-login-store.js";
export declare const TerminalJiraSignOutPropsSchema: z.ZodObject<{
    store: z.ZodCustom<JiraLoginStore, JiraLoginStore>;
    lockWaitMs: z.ZodInt;
    output: z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>;
}, z.core.$strip>;
export type TerminalJiraSignOutProps = z.input<typeof TerminalJiraSignOutPropsSchema>;
