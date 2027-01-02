import type { JiraLoginStore } from "../../../atlassian-sign-in/jira-login/jira-login-store.js";
import type { JiraLogin } from "../../../atlassian-sign-in/jira-login/jira-login.schema.js";
import { SavedLoginJiraAccessTokenSource } from "../../../atlassian-sign-in/renewal/saved-login-jira-access-token-source.js";
import type { Config } from "../../../shared/config.js";
import type { Env } from "../../../shared/env.js";
import { JiraCloudIdSchema, jiraTenantInfoPath } from "../jira-cloud-id.schema.js";
import { EnvJiraAccessTokenSource } from "./access-token-source/env-jira-access-token-source.js";
import { FileJiraAccessTokenSource } from "./access-token-source/file-jira-access-token-source.js";
import type { JiraAccessTokenSource } from "./access-token-source/jira-access-token-source.js";
import { ConfluenceApprovalSchema } from "./confluence-scope.schema.js";
import { JiraSiteNotInLoginError, UnlistedJiraCredentialError } from "./jira-connection-errors.js";
import type {
  JiraConnectionResolution,
  JiraOAuthTokenVariable,
  JiraSignIn,
  MissingJiraCredential,
} from "./jira-connection-resolution.js";
import { JiraConnectionSourcePropsSchema, type JiraConnectionSourceProps } from "./jira-connection-source.schema.js";

export type JiraConnectionConfig = Pick<Config, "jiraHost" | "jiraEmail" | "jiraCloudId">;
export type JiraConnectionEnv = Pick<
  Env,
  "jiraToken" | "jiraTokenVariable" | "jiraEmail" | "jiraHost" | "jiraOauthTokenFile" | "jiraOauthToken" | "jiraCloudId"
>;

const loginCommand = "`flight-rules auth login jira`";

interface OAuthTokenChoice {
  variable: JiraOAuthTokenVariable;
  source: JiraAccessTokenSource;
}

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
export class ConfiguredJiraConnectionSource implements JiraConnectionSource {
  private readonly loginStore: JiraLoginStore | undefined;

  constructor(props: JiraConnectionSourceProps = {}) {
    this.loginStore = JiraConnectionSourcePropsSchema.parse(props).loginStore;
  }

  resolve(config: JiraConnectionConfig, env: JiraConnectionEnv): JiraConnectionResolution {
    const host = this.nonBlank(env.jiraHost) ?? this.nonBlank(config.jiraHost);
    const oauth = this.oauthToken(env);
    if (oauth !== undefined) {
      const cloudId = this.nonBlank(env.jiraCloudId)?.trim() ?? this.nonBlank(config.jiraCloudId);
      return this.resolveOAuth(oauth, cloudId, host);
    }

    const token = this.nonBlank(env.jiraToken);
    if (token === undefined && this.loginStore !== undefined) {
      const login = this.loginStore.readSync();
      if (login !== undefined) return this.resolveSavedLogin(this.loginStore, login, host);
    }

    const email = this.nonBlank(env.jiraEmail) ?? this.nonBlank(config.jiraEmail);
    const signIn: JiraSignIn = { method: "API token", variable: env.jiraTokenVariable ?? "JIRA_TOKEN" };

    if (token !== undefined && email !== undefined && host !== undefined) {
      return { kind: "connected", connection: { host, email, token }, signIn };
    }

    const absent: MissingJiraCredential[] = [];
    if (token === undefined) {
      const otherWay = this.loginStore === undefined ? "" : `, or sign in with ${loginCommand}`;
      absent.push({
        name: "JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY)",
        message: `JIRA_TOKEN (or JIRA_API_TOKEN / JIRA_API_KEY) environment variable is required${otherWay}`,
      });
    }
    if (email === undefined) {
      absent.push({
        name: "JIRA_EMAIL (or jiraEmail in the config)",
        message: "JIRA_EMAIL environment variable or jiraEmail config is required",
      });
    }
    if (host === undefined) absent.push(this.missingHost());

    if (token !== undefined) return this.missing(absent, signIn);
    return { ...this.missing(absent, undefined), ...this.loginInstead() };
  }

  private oauthToken(env: JiraConnectionEnv): OAuthTokenChoice | undefined {
    const tokenFile = this.nonBlank(env.jiraOauthTokenFile);
    if (tokenFile !== undefined) {
      return { variable: "JIRA_OAUTH_TOKEN_FILE", source: new FileJiraAccessTokenSource({ tokenFile }) };
    }

    const token = this.nonBlank(env.jiraOauthToken);
    if (token === undefined) return undefined;
    return { variable: "JIRA_OAUTH_TOKEN", source: new EnvJiraAccessTokenSource({ token }) };
  }

  private resolveOAuth(
    oauth: OAuthTokenChoice,
    cloudId: string | undefined,
    host: string | undefined,
  ): JiraConnectionResolution {
    const signIn: JiraSignIn = { method: "OAuth token", variable: oauth.variable };
    const validCloudId = JiraCloudIdSchema.safeParse(cloudId);
    if (validCloudId.success && host !== undefined) {
      const accessToken = () => oauth.source.accessToken();
      const connection = { host, cloudId: validCloudId.data, accessToken };
      return { kind: "connected", connection, signIn };
    }

    const lookup = `https://${host ?? "<host>"}${jiraTenantInfoPath} shows the id`;
    const absent: MissingJiraCredential[] = [];
    if (cloudId === undefined) {
      absent.push({
        name: "JIRA_CLOUD_ID (or jiraCloudId in the config)",
        message: `JIRA_CLOUD_ID environment variable or jiraCloudId config is required with ${oauth.variable}; ${lookup}`,
      });
    } else if (!validCloudId.success) {
      absent.push({
        name: "a valid JIRA_CLOUD_ID (or jiraCloudId in the config)",
        message: `JIRA_CLOUD_ID (or jiraCloudId in the config) is not a valid cloud id; ${lookup}`,
      });
    }
    if (host === undefined) absent.push(this.missingHost());

    return this.missing(absent, signIn);
  }

  private resolveSavedLogin(
    store: JiraLoginStore,
    login: JiraLogin,
    host: string | undefined,
  ): JiraConnectionResolution {
    const signIn: JiraSignIn = { method: "saved login" };
    if (host === undefined) return this.missing([this.missingHost()], signIn);

    const site = login.sites.find((covered) => covered.host.toLowerCase() === host.toLowerCase());
    if (site === undefined) {
      throw new JiraSiteNotInLoginError({ host, covered: login.sites.map((covered) => covered.host) });
    }

    const source = new SavedLoginJiraAccessTokenSource({ store });
    const connection = {
      host,
      cloudId: site.cloudId,
      accessToken: (refused?: string) => source.accessToken(refused),
      confluenceApproved: ConfluenceApprovalSchema.parse(login.accessToken.scope),
    };
    return { kind: "connected", connection, signIn };
  }

  /** Says that signing in would do instead, where the saved login can be used. */
  private loginInstead(): { insteadOfToken?: string } {
    if (this.loginStore === undefined) return {};
    return { insteadOfToken: `${loginCommand} can be used in place of the token and the email` };
  }

  private missingHost(): MissingJiraCredential {
    return {
      name: "JIRA_HOST (or jiraHost in the config)",
      message: "JIRA_HOST environment variable or jiraHost config is required",
    };
  }

  private missing(
    absent: MissingJiraCredential[],
    signIn: JiraSignIn | undefined,
  ): Extract<JiraConnectionResolution, { kind: "missing" }> {
    const [first, ...rest] = absent;
    if (first === undefined) throw new UnlistedJiraCredentialError();
    return { kind: "missing", missing: [first, ...rest], ...(signIn === undefined ? {} : { signIn }) };
  }

  private nonBlank(value: string | undefined): string | undefined {
    return value?.trim() ? value : undefined;
  }
}

export const jiraConnectionSource: JiraConnectionSource = new ConfiguredJiraConnectionSource();
