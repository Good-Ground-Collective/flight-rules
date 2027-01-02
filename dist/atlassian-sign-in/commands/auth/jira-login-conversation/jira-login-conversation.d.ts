export interface JiraLoginChoices {
    site?: string | undefined;
    port?: number | undefined;
    openBrowser: boolean;
}
/** Signs one person in to Jira, telling them what to do and asking what only they can decide. */
export interface JiraLoginConversation {
    run(choices: JiraLoginChoices): Promise<void>;
}
