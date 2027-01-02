import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import { JiraCloudIdSchema } from "../jira-cloud-id.schema.js";
import { UnlistedJiraCredentialError } from "./jira-connection-errors.js";
import type { JiraConnectionResolution, MissingJiraCredential } from "./jira-connection-resolution.js";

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
export class ConfiguredJiraConnectionSource implements JiraConnectionSource {
  resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution {
    const host = this.nonBlank(env.jiraHost) ?? this.nonBlank(config.jiraHost);
    const oauthToken = this.nonBlank(env.jiraOauthToken);
    if (oauthToken !== undefined) {
      const cloudId = this.nonBlank(env.jiraCloudId)?.trim() ?? this.nonBlank(config.jiraCloudId);
      return this.resolveOAuth(oauthToken, cloudId, host);
    }

    const token = this.nonBlank(env.jiraToken);
    const email = this.nonBlank(env.jiraEmail) ?? this.nonBlank(config.jiraEmail);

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
    if (host === undefined) absent.push(this.missingHost());

    return this.missing(absent);
  }

  private resolveOAuth(
    oauthToken: string,
    cloudId: string | undefined,
    host: string | undefined,
  ): JiraConnectionResolution {
    const validCloudId = JiraCloudIdSchema.safeParse(cloudId);
    if (validCloudId.success && host !== undefined) {
      const connection = { host, cloudId: validCloudId.data, accessToken: () => Promise.resolve(oauthToken) };
      return { kind: "connected", connection, signIn: "OAuth token" };
    }

    const lookup = `https://${host ?? "<host>"}/_edge/tenant_info shows the id`;
    const absent: MissingJiraCredential[] = [];
    if (cloudId === undefined) {
      absent.push({
        name: "JIRA_CLOUD_ID (or jiraCloudId in the config)",
        message: `JIRA_CLOUD_ID environment variable or jiraCloudId config is required with JIRA_OAUTH_TOKEN; ${lookup}`,
      });
    } else if (!validCloudId.success) {
      absent.push({
        name: "a valid JIRA_CLOUD_ID (or jiraCloudId in the config)",
        message: `JIRA_CLOUD_ID (or jiraCloudId in the config) is not a valid cloud id; ${lookup}`,
      });
    }
    if (host === undefined) absent.push(this.missingHost());

    return this.missing(absent);
  }

  private missingHost(): MissingJiraCredential {
    return {
      name: "JIRA_HOST (or jiraHost in the config)",
      message: "JIRA_HOST environment variable or jiraHost config is required",
    };
  }

  private missing(absent: MissingJiraCredential[]): JiraConnectionResolution {
    const [first, ...rest] = absent;
    if (first === undefined) throw new UnlistedJiraCredentialError();
    return { kind: "missing", missing: [first, ...rest] };
  }

  private nonBlank(value: string | undefined): string | undefined {
    return value?.trim() ? value : undefined;
  }
}

export const jiraConnectionSource: JiraConnectionSource = new ConfiguredJiraConnectionSource();
