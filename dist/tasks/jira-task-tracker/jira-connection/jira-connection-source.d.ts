import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import type { JiraConnectionResolution } from "./jira-connection-resolution.js";
import { type JiraConnectionSourceProps } from "./jira-connection-source.schema.js";
export type JiraConnectionConfig = Pick<Config, "jiraHost" | "jiraEmail" | "jiraCloudId">;
export type JiraConnectionEnv = Pick<Env, "jiraToken" | "jiraTokenVariable" | "jiraEmail" | "jiraHost" | "jiraOauthTokenFile" | "jiraOauthToken" | "jiraCloudId">;
export interface JiraConnectionSource {
    /**
     * Throws when the saved login would be used and cannot be: its file is unreadable or damaged, or it
     * does not cover the configured site.
     */
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
}
/**
 * Decides, from config, environment and the saved login, how to sign in to Jira. The environment wins over config.
 * `JIRA_OAUTH_TOKEN_FILE` wins over `JIRA_OAUTH_TOKEN`, and either wins over the API token. Once one
 * is set nothing falls back past it, even if the file turns out to be unusable when a request reads it.
 * Missing items are listed in the order a command reports them: token, email, host for an API token;
 * cloud id, host for an OAuth token. An API token whose variable the environment did not record is
 * named `JIRA_TOKEN`.
 *
 * The saved login comes last, and only with a `loginStore`: it is not read while any token variable is
 * set, even one whose sign-in is incomplete. Its cloud id is the one it holds for the configured host.
 */
export declare class ConfiguredJiraConnectionSource implements JiraConnectionSource {
    private readonly loginStore;
    constructor(props?: JiraConnectionSourceProps);
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
    private oauthToken;
    private resolveOAuth;
    private resolveSavedLogin;
    /** Says that signing in would do instead, where the saved login can be used. */
    private loginInstead;
    private missingHost;
    private missing;
    private nonBlank;
}
export declare const jiraConnectionSource: JiraConnectionSource;
