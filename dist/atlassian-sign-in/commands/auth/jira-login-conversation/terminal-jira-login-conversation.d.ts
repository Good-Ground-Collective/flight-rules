import type { JiraLoginChoices, JiraLoginConversation } from "./jira-login-conversation.js";
import { type TerminalJiraLoginConversationProps } from "./terminal-jira-login-conversation.schema.js";
/** Holds the sign-in in a terminal: prompts and progress on stderr, the one result line on stdout. */
export declare class TerminalJiraLoginConversation implements JiraLoginConversation {
    private readonly signIn;
    private readonly opener;
    private readonly prompt;
    private readonly output;
    private readonly errorOutput;
    private readonly configuredHost;
    private readonly tokenVariable;
    constructor(props: TerminalJiraLoginConversationProps);
    run(choices: JiraLoginChoices): Promise<void>;
    private awaitApproval;
    private paste;
    private chooseSite;
    private report;
    private tell;
}
