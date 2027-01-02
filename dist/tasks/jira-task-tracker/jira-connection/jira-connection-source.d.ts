import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import type { JiraConnectionResolution } from "./jira-connection-resolution.js";
export type JiraConnectionConfig = Pick<Config, "jiraHost" | "jiraEmail" | "jiraCloudId">;
export type JiraConnectionEnv = Pick<Env, "jiraToken" | "jiraEmail" | "jiraHost" | "jiraOauthTokenFile" | "jiraOauthToken" | "jiraCloudId">;
export interface JiraConnectionSource {
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
}
/**
 * Decides, from config and environment, how to sign in to Jira. The environment wins over config.
 * `JIRA_OAUTH_TOKEN_FILE` wins over `JIRA_OAUTH_TOKEN`, and either wins over the API token. Once one
 * is set nothing falls back past it, even if the file turns out to be unusable when a request reads it.
 * Missing items are listed in the order a command reports them: token, email, host for an API token;
 * cloud id, host for an OAuth token.
 */
export declare class ConfiguredJiraConnectionSource implements JiraConnectionSource {
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
    private oauthSignIn;
    private resolveOAuth;
    private missingHost;
    private missing;
    private nonBlank;
}
export declare const jiraConnectionSource: JiraConnectionSource;
