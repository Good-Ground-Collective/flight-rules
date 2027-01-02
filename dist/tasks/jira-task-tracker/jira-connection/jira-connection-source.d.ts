import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import type { JiraConnectionResolution } from "./jira-connection-resolution.js";
export type JiraConnectionConfig = Pick<Config, "jiraHost" | "jiraEmail" | "jiraCloudId">;
export type JiraConnectionEnv = Pick<Env, "jiraToken" | "jiraEmail" | "jiraHost" | "jiraOauthToken" | "jiraCloudId">;
export interface JiraConnectionSource {
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
}
/**
 * Decides, from config and environment, how to sign in to Jira. The environment wins over config.
 * `JIRA_OAUTH_TOKEN` wins over the API token, and once it is set nothing falls back to the API token.
 * Missing items are listed in the order a command reports them: token, email, host for an API token;
 * cloud id, host for an OAuth token.
 */
export declare class ConfiguredJiraConnectionSource implements JiraConnectionSource {
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
    private resolveOAuth;
    private missingHost;
    private missing;
    private nonBlank;
}
export declare const jiraConnectionSource: JiraConnectionSource;
