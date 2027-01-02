import type { JiraLoginStatus } from "./jira-login-status.js";
import { type TerminalJiraLoginStatusProps } from "./terminal-jira-login-status.schema.js";
/** Shows the login on stdout, with notices about what commands use instead or refuse on stderr. */
export declare class TerminalJiraLoginStatus implements JiraLoginStatus {
    private readonly store;
    private readonly env;
    private readonly configuredHost;
    private readonly tokenVariable;
    private readonly limit;
    private readonly output;
    private readonly errorOutput;
    constructor(props: TerminalJiraLoginStatusProps);
    run(): Promise<void>;
    private savedLogin;
    /**
     * Asks on the site chosen at sign-in, which is listed first. The login is renewed before that if
     * it has to be, so that the renewal is not cut short by Jira's time limit.
     */
    private askWho;
    /** Nothing Jira wrote is repeated in a reason. */
    private classifyFailure;
    private show;
    /** Says what a Jira command run here would fail with before sending anything. */
    private tellWhatCommandsRefuse;
    private tell;
}
