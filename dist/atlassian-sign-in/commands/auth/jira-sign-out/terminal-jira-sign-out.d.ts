import type { JiraSignOut } from "./jira-sign-out.js";
import { type TerminalJiraSignOutProps } from "./terminal-jira-sign-out.schema.js";
/** Signs out under the login lock, so that a renewal underway cannot save the login again. */
export declare class TerminalJiraSignOut implements JiraSignOut {
    private readonly store;
    private readonly lockWaitMs;
    private readonly output;
    constructor(props: TerminalJiraSignOutProps);
    run(): Promise<void>;
    /** Whether anyone was signed in. */
    private removeAndReportSignedIn;
    private tell;
}
