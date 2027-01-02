import type { JiraAccessTokenSource } from "../../tasks/jira-task-tracker/jira-connection/access-token-source/jira-access-token-source.js";
export interface RenewingJiraAccessTokenSource extends JiraAccessTokenSource {
    /** An access token that has not expired. `refused` is a token Jira would not take, which is not given again. */
    accessToken(refused?: string): Promise<string>;
}
