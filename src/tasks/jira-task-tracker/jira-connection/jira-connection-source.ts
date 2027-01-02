import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import type { JiraConnectionResolution, MissingJiraCredential } from "./jira-connection-resolution.js";

export type JiraConnectionConfig = Pick<Config, "jiraHost" | "jiraEmail">;
export type JiraConnectionEnv = Pick<Env, "jiraToken" | "jiraEmail" | "jiraHost">;

export interface JiraConnectionSource {
  resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution;
}

/**
 * Decides, from config and environment, how to sign in to Jira. The environment wins over config.
 * Missing items are listed in the order a command reports them: token, email, host.
 */
export class ConfiguredJiraConnectionSource implements JiraConnectionSource {
  resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution {
    const token = this.present(env.jiraToken);
    const email = this.present(env.jiraEmail) ?? this.present(config.jiraEmail);
    const host = this.present(env.jiraHost) ?? this.present(config.jiraHost);

    if (token !== undefined && email !== undefined && host !== undefined) {
      return { kind: "connected", connection: { host, email, token }, signIn: "API token" };
    }

    const absent: MissingJiraCredential[] = [];
    if (token === undefined) {
      absent.push({
        name: "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY)",
        message: "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY) environment variable is required",
      });
    }
    if (email === undefined) {
      absent.push({
        name: "JIRA_EMAIL (or jiraEmail in the config)",
        message: "JIRA_EMAIL environment variable or jiraEmail config is required",
      });
    }
    const hostItem = {
      name: "JIRA_HOST (or jiraHost in the config)",
      message: "JIRA_HOST environment variable or jiraHost config is required",
    };
    if (host === undefined) absent.push(hostItem);
    const [first = hostItem, ...rest] = absent;
    return { kind: "missing", missing: [first, ...rest] };
  }

  private present(value: string | undefined): string | undefined {
    return value?.trim() ? value : undefined;
  }
}

export const jiraConnectionSource: JiraConnectionSource = new ConfiguredJiraConnectionSource();
