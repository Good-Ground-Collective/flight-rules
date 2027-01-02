import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import type { JiraConnectionResolution } from "./jira-connection-resolution.js";
export type JiraConnectionConfig = Pick<Config, "jiraHost" | "jiraEmail">;
export type JiraConnectionEnv = Pick<Env, "jiraToken" | "jiraEmail" | "jiraHost">;
export interface JiraConnectionSource {
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
}
/**
 * Decides, from config and environment, how to sign in to Jira. The environment wins over config.
 * Missing items are listed in the order a command reports them: token, email, host.
 */
export declare class ConfiguredJiraConnectionSource implements JiraConnectionSource {
    resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
    private nonBlank;
}
export declare const jiraConnectionSource: JiraConnectionSource;
