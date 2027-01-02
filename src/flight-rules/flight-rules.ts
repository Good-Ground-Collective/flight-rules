import { FileDocResolver, type DocResolver } from "../bundled-docs/doc-resolver/doc-resolver.js";
import { resolve } from "node:path";
import { z } from "zod";
import { NodeGitExecutor, type GitExecutor } from "../git/git-executor/git-executor.js";
import { GhPullRequestHost } from "../pr/pull-request-host/gh-pull-request-host.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../shared/config.js";
import { ConfigStore } from "../shared/config-store.js";
import {
  FileNativeInstallation,
  NativeHostSchema,
  type NativeHost,
  type NativeInstallation,
} from "../plugins/native-installation/native-installation.js";
import type { HostSettingsSource } from "../shared/host-settings/host-settings-source.js";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import { DirectoryScanCloneLocator } from "../git/clone-locator/directory-scan-clone-locator.js";
import { ConfigSchema } from "../shared/config.js";
import { GhCliGitHubLogin } from "../github-login/gh-cli-github-login.js";
import type { GitHubLogin } from "../github-login/github-login.js";
import { WorktreeLocator } from "../git/worktree-locator/worktree-locator.js";
import { EvidenceLocation } from "../tasks/evidence/evidence-location.js";
import { EnvLoader } from "../shared/env.js";
import { GitHubTaskTracker } from "../tasks/github-task-tracker/github-task-tracker.js";
import { JiraTaskTracker } from "../tasks/jira-task-tracker/jira-task-tracker.js";
import type { TaskTracker } from "../tasks/task-tracker/task-tracker.js";
import { NodeToolProbe, type ToolProbe } from "../tasks/tool-probe/tool-probe.js";
import {
  NodeRepositoryReadiness,
  type RepositoryReadiness,
} from "../tasks/readiness/repository-readiness.js";
import type { ActingIdentity } from "../github-app/acting-identity.schema.js";
import { ActingCommitAttribution } from "../github-app/acting-commit-attribution.js";
import { GitDataSignedPusher } from "../git/signed-push/git-data-signed-pusher.js";
import type { GitIdentity } from "../git/git-identity/git-identity.schema.js";
import { DefaultMergeCoAuthorResolver } from "../github-app/merge-co-author-resolver.js";
import { NodeGitHubAppIdentityCheck } from "../tasks/readiness/app-identity-check/node-github-app-identity-check.js";
import { ConfiguredGitHubAppIdentitySource } from "../github-app/github-app-identity-source.js";
import { FlightRulesPropsSchema, type FlightRulesProps } from "./flight-rules.schema.js";
import {
  DefaultLocalDiscoveryOperations,
  type LocalDiscoveryOperations,
} from "../operations/local-discovery-operations.js";
import { FlightRulesHome } from "../shared/flight-rules-home/flight-rules-home.js";
import { FileTicketShapeStore } from "../tasks/ticket-shape/file-ticket-shape-store.js";
import { MissingJiraCredentialError } from "../tasks/jira-task-tracker/jira-connection/jira-connection-errors.js";
import {
  ConfiguredJiraConnectionSource,
  jiraConnectionSource,
  type JiraConnectionSource,
} from "../tasks/jira-task-tracker/jira-connection/jira-connection-source.js";
import { FileJiraLoginStore } from "../atlassian-sign-in/jira-login/file-jira-login-store.js";
import { JiraMappingFieldCheck } from "../tasks/ticket-shape/jira-mapping-field-check.js";
import type { MappingFieldCheck } from "../tasks/ticket-shape/mapping-field-check.js";
import type { TicketShapeStore } from "../tasks/ticket-shape/ticket-shape-store.js";
import { DocCharterCatalog } from "../bundled-docs/charter-catalog/charter-catalog.js";
import { GitRepositoryPaths } from "../bundled-docs/charter-catalog/repository-paths.js";
import {
  DefaultGitConfigOperations,
  type ConfigOperationPolicy,
  type GitConfigOperations,
} from "../operations/git-config-operations.js";
import {
  DefaultReviewOperations,
  ReviewOperationsLaunchPropsSchema,
  type ReviewOperations,
  type ReviewOperationsLaunchProps,
} from "../operations/review-operations.js";
import { DefaultTrackerEntityOperations } from "../operations/tracker-entity-operations.js";
import { ClaudeInstalledPlugin } from "../plugins/plugin-version/claude-installed-plugin.js";
import { CodexInstalledPlugin } from "../plugins/plugin-version/codex-installed-plugin.js";
import { DefaultPluginVersionCheck } from "../plugins/plugin-version/default-plugin-version-check.js";
import { PathCommandVersion } from "../plugins/plugin-version/path-command-version.js";
import type { PluginVersionCheck } from "../plugins/plugin-version/plugin-version-check.js";
import type { TrackerEntityOperations } from "../operations/tracker-entity-operations.js";

export interface HostResolution {
  /** The host whose environment supplied the session id; ranks below an explicit host. */
  sessionHost?: NativeHost | undefined;
}

export interface FlightRules {
  installation(): NativeInstallation;
  /** The explicit host, then the session's host, then the installation's host, then claude. */
  host(resolution?: HostResolution): NativeHost;
  configPath(): string;
  configStore(): ConfigStore;
  /** The main checkout when the working directory is a linked git worktree. */
  mainCheckout(): string | undefined;
  /** Finds local clones from the configured repositoryRoots and repositories; one instance, so each root is scanned once. */
  cloneLocator(): CloneLocator;
  evidence(): EvidenceLocation;
  config(overrideTracker?: string): Config;
  /**
   * A GitHub tracker sends the app's installation token with its requests unless `actAs` is "me" or no app is
   * configured; in those two cases it uses GITHUB_TOKEN. Without that, it is an error, unless the `ghLogin` prop is
   * on: then the first request asks `gh` for its login, and fails when that is missing or must not be used.
   *
   * A Jira tracker signs in with the token in the environment. With the `jiraLogin` prop on, and no token variable
   * set, it uses the saved Jira login.
   */
  tracker(overrideTracker?: string, actAs?: "me"): TaskTracker;
  /** `github:owner/repo` or `jira:<host>`, lowercased and built after environment overrides; what a mission is keyed by. */
  trackerIdentity(overrideTracker?: string): string;
  /**
   * gh children receive the installation token as GH_TOKEN unless `actAs` is "me" or no app is configured; then gh
   * uses its own keyring or the inherited GH_TOKEN.
   */
  prHost(overrideTracker?: string, overrideRepository?: string, actAs?: "me"): PullRequestHost;
  /** `--as me` gives the owner; otherwise the configured GitHub App, or the owner when none is configured. Makes no network call. */
  identity(actAs?: "me"): ActingIdentity;
  /** The co-author a squash or merge credits for the acting identity: the app's configured co-author, or none for the owner and `--as me`. */
  mergeCoAuthor(actAs?: "me"): GitIdentity | undefined;
  git(): GitExecutor;
  probe(): ToolProbe;
  /** Inspects the identity `actAs` selects, as {@link FlightRules.identity} does. */
  readiness(actAs?: "me"): RepositoryReadiness;
  docs(): DocResolver;
  /** The ticket shape mappings in the flight-rules home folder named by this instance's environment. */
  ticketShapes(): TicketShapeStore;
  /**
   * Checks mapped Jira fields with the credentials in this instance's environment, never process.env, or with the
   * saved Jira login as {@link FlightRules.tracker} does.
   */
  mappingFieldCheck(): MappingFieldCheck;
  localOperations(): LocalDiscoveryOperations;
  /** Compares the command on this instance's PATH with the plugin its host has installed. */
  pluginVersionCheck(): PluginVersionCheck;
  /** `getActAs` selects the acting identity: the configured GitHub App commits as the bot with the owner as co-author, and `me` commits as the owner. */
  gitConfigOperations(policy?: ConfigOperationPolicy, getActAs?: () => "me" | undefined): GitConfigOperations;
  reviewOperations(props?: ReviewOperationsLaunchProps): ReviewOperations;
  trackerEntityOperations(): TrackerEntityOperations;
}

/** Constructs services on demand so config and credentials are only required by their consumers. */
export class DefaultFlightRules implements FlightRules {
  private readonly cwd: string;
  private readonly env: Record<string, string | undefined>;
  private readonly launchEnv: Record<string, string | undefined>;
  private readonly gitEnv: Record<string, string | undefined>;
  private readonly explicitConfigPath: string | undefined;
  private readonly hostSettings: HostSettingsSource | undefined;
  private readonly explicitHost: NativeHost | undefined;
  private readonly actAs: "me" | undefined;
  private readonly configWritePolicy: FlightRulesProps["configWritePolicy"];
  private readonly githubLogin: GitHubLogin | undefined;
  private readonly jiraLogin: boolean;
  private locator: CloneLocator | undefined;
  private untrackedRoot: { value: string | undefined } | undefined;

  constructor(props: FlightRulesProps = {}) {
    const parsed = FlightRulesPropsSchema.parse({
      ...props,
      env: props.env === undefined ? undefined : { ...props.env },
    });
    this.cwd = resolve(parsed.cwd ?? process.cwd());
    this.env = props.env ?? process.env;
    this.launchEnv = { ...(props.env ?? process.env) };
    this.gitEnv = { ...(props.env ?? process.env) };
    this.explicitConfigPath = parsed.configPath;
    this.hostSettings = props.hostSettings;
    this.explicitHost = parsed.host;
    this.actAs = parsed.actAs;
    this.configWritePolicy = parsed.configWritePolicy;
    this.githubLogin = parsed.ghLogin ? new GhCliGitHubLogin({ cwd: this.cwd, env: this.env }) : undefined;
    this.jiraLogin = parsed.jiraLogin;
  }

  configPath(): string {
    return this.configStore().filePath();
  }

  configStore(): ConfigStore {
    const env =
      this.explicitConfigPath === undefined
        ? this.env
        : { ...this.env, FLIGHT_RULES_CONFIG: this.explicitConfigPath };
    const untrackedRoot = this.mainCheckout();
    return new ConfigStore({
      cwd: this.cwd,
      env,
      host: this.host(),
      ...(this.hostSettings !== undefined ? { hostSettings: this.hostSettings } : {}),
      ...(untrackedRoot !== undefined ? { untrackedRoot } : {}),
    });
  }

  host(resolution: HostResolution = {}): NativeHost {
    return NativeHostSchema.parse(
      this.explicitHost ??
        this.env["FLIGHT_RULES_HOST"] ??
        resolution.sessionHost ??
        this.installation().host() ??
        "claude",
    );
  }

  installation(): NativeInstallation {
    return FileNativeInstallation.fromInstall({
      moduleUrl: import.meta.url,
      cwd: this.cwd,
      env: this.env,
    });
  }

  /** Looked up once per instance. */
  mainCheckout(): string | undefined {
    this.untrackedRoot ??= { value: new WorktreeLocator().mainCheckoutFor(this.cwd) };
    return this.untrackedRoot.value;
  }

  cloneLocator(): CloneLocator {
    if (this.locator === undefined) {
      const { repositoryRoots, repositories } = z
        .object({
          repositoryRoots: ConfigSchema.shape.repositoryRoots,
          repositories: ConfigSchema.shape.repositories,
        })
        .parse(this.configStore().inspect().values);
      this.locator = new DirectoryScanCloneLocator({
        ...(repositoryRoots === undefined ? {} : { roots: repositoryRoots }),
        ...(repositories === undefined ? {} : { repositories }),
      });
    }
    return this.locator;
  }

  evidence(): EvidenceLocation {
    return new EvidenceLocation({ cwd: this.cwd, mainCheckout: this.mainCheckout() });
  }

  config(overrideTracker?: string): Config {
    const config = this.configStore().load();
    if (overrideTracker === undefined) return config;
    if (overrideTracker !== "github" && overrideTracker !== "jira") {
      throw new Error(`Invalid --tracker "${overrideTracker}" — expected "github" or "jira"`);
    }
    return { ...config, tracker: overrideTracker };
  }

  tracker(overrideTracker?: string, actAs?: "me"): TaskTracker {
    const config = this.config(overrideTracker);
    const env = new EnvLoader().load(this.env);

    if (config.tracker === "github") {
      const identity = this.identity(actAs);
      if (config.repo === undefined) throw new Error("repo is required when tracker is github");

      const [owner, repo] = config.repo.split("/");
      if (owner === undefined || repo === undefined) {
        throw new Error(`Invalid repo format "${config.repo}" — expected "owner/repo"`);
      }

      if (identity.kind === "app") {
        const { app } = identity;
        const slug = config.repo;
        return new GitHubTaskTracker({
          token: () => app.installationToken(slug),
          evictToken: () => app.evict(slug),
          owner,
          repo,
        });
      }

      const login = this.githubLogin;
      if (login !== undefined && !env.githubToken?.trim()) {
        return new GitHubTaskTracker({
          token: () => login.token(),
          evictToken: () => login.dropToken(),
          signIn: "gh-login",
          owner,
          repo,
        });
      }

      if (env.githubToken === undefined)
        throw new Error("GITHUB_TOKEN environment variable is required");
      return new GitHubTaskTracker({ token: env.githubToken, owner, repo });
    }

    const jira = this.jiraConnections().resolve(config, env);
    if (jira.kind === "missing") throw new MissingJiraCredentialError(jira.missing[0].message);
    if (config.jiraProject === undefined)
      throw new Error("jiraProject is required when tracker is jira");

    return new JiraTaskTracker({
      ...jira.connection,
      project: config.jiraProject,
      ...(env.jiraReporterAccountId !== undefined ? { defaultReporter: env.jiraReporterAccountId } : {}),
      ...(config.jpdProject !== undefined ? { jpdProject: config.jpdProject } : {}),
      ...(config.confluenceSpaceKey !== undefined
        ? { confluenceSpaceKey: config.confluenceSpaceKey }
        : {}),
    });
  }

  trackerIdentity(overrideTracker?: string): string {
    const config = this.config(overrideTracker);
    if (config.tracker === "github") {
      if (config.repo === undefined) throw new Error("repo is required when tracker is github");
      return `github:${config.repo.toLowerCase()}`;
    }

    const host = new EnvLoader().load(this.env).jiraHost ?? config.jiraHost;
    if (host === undefined) throw new Error("JIRA_HOST environment variable or jiraHost config is required");
    return `jira:${host.toLowerCase()}`;
  }

  prHost(overrideTracker?: string, overrideRepository?: string, actAs?: "me"): PullRequestHost {
    const config = this.config(overrideTracker);
    if (overrideRepository !== undefined && !/^[^/\s]+\/[^/\s]+$/.test(overrideRepository)) {
      throw new Error(`Invalid --repository "${overrideRepository}" — expected "owner/repo"`);
    }
    const repo = overrideRepository ?? config.repo;

    if (repo === undefined) {
      throw new Error("repo (owner/repo) is required in config to create pull requests");
    }

    const identity = this.identity(actAs);
    if (identity.kind === "app") {
      const { app } = identity;
      return new GhPullRequestHost({
        repo,
        cwd: this.cwd,
        env: this.launchEnv,
        githubToken: () => app.installationToken(repo),
        evictGithubToken: () => app.evict(repo),
      });
    }

    return new GhPullRequestHost({ repo, cwd: this.cwd, env: this.launchEnv });
  }

  identity(actAs: "me" | undefined = this.actAs): ActingIdentity {
    if (actAs === "me") return { kind: "owner" };
    const config = z
      .object({
        githubAppId: ConfigSchema.shape.githubAppId,
        githubAppSlug: ConfigSchema.shape.githubAppSlug,
        githubAppPrivateKeyPath: ConfigSchema.shape.githubAppPrivateKeyPath,
        coAuthorName: ConfigSchema.shape.coAuthorName,
        coAuthorEmail: ConfigSchema.shape.coAuthorEmail,
      })
      .parse(this.configStore().inspect().values);
    const app = new ConfiguredGitHubAppIdentitySource().resolve(config, new EnvLoader().load(this.env));
    return app === undefined ? { kind: "owner" } : { kind: "app", app };
  }

  mergeCoAuthor(actAs: "me" | undefined = this.actAs): GitIdentity | undefined {
    return new DefaultMergeCoAuthorResolver().resolve(this.identity(actAs));
  }

  git(): GitExecutor {
    return new NodeGitExecutor({ cwd: this.cwd, env: this.gitEnv });
  }

  gitConfigOperations(policy?: ConfigOperationPolicy, getActAs: () => "me" | undefined = () => this.actAs): GitConfigOperations {
    return new DefaultGitConfigOperations({
      cwd: this.cwd,
      configStore: this.configStore(),
      git: this.git(),
      agentEnv: this.gitEnv["AI_AGENT"],
      getCommitAttribution: () => new ActingCommitAttribution({ getIdentity: () => this.identity(getActAs()) }).resolve(),
      getSignedPusher: () => {
        const acting = this.identity(getActAs());
        return acting.kind === "app" ? new GitDataSignedPusher({ cwd: this.cwd, env: this.gitEnv, app: acting.app }) : undefined;
      },
      configPolicy: policy ?? this.configWritePolicy,
    });
  }

  probe(): ToolProbe {
    return new NodeToolProbe({
      cwd: this.cwd,
      env: this.env,
      getSecrets: () => this.githubLogin?.seenSecrets() ?? [],
    });
  }

  readiness(actAs?: "me"): RepositoryReadiness {
    return new NodeRepositoryReadiness({
      cwd: this.cwd,
      env: this.env,
      getIdentityCheck: () => new NodeGitHubAppIdentityCheck({ identity: this.identity(actAs) }),
      jiraConnections: this.jiraConnections(),
      ...(this.githubLogin === undefined ? {} : { githubLogin: this.githubLogin }),
    });
  }

  docs(): DocResolver {
    return FileDocResolver.fromInstall({ moduleUrl: import.meta.url, env: this.env });
  }

  ticketShapes(): TicketShapeStore {
    return new FileTicketShapeStore({ home: new FlightRulesHome({ env: { ...this.env } }) });
  }

  mappingFieldCheck(): MappingFieldCheck {
    return new JiraMappingFieldCheck({ env: { ...this.env }, jiraConnections: this.jiraConnections() });
  }

  localOperations(): LocalDiscoveryOperations {
    return new DefaultLocalDiscoveryOperations({
      cwd: this.cwd,
      getConfig: () => this.config(),
      getConfigStore: () => this.configStore(),
      getCharters: () => new DocCharterCatalog({ docs: this.docs() }),
      getRepositoryPaths: () => new GitRepositoryPaths({ cwd: this.cwd }),
      getEvidence: () => this.evidence(),
      getReadiness: () => this.readiness(),
      getProbe: () => this.probe(),
      getTracker: () => this.tracker(),
      getConfigPath: () => this.configPath(),
      getTicketShapes: () => this.ticketShapes(),
      getFieldCheck: () => this.mappingFieldCheck(),
      getPluginVersionCheck: () => this.pluginVersionCheck(),
    });
  }

  pluginVersionCheck(): PluginVersionCheck {
    const env = { ...this.env };
    return new DefaultPluginVersionCheck({
      plugin:
        this.host() === "codex" ? new CodexInstalledPlugin({ env }) : new ClaudeInstalledPlugin({ cwd: this.cwd, env }),
      command: new PathCommandVersion({ cwd: this.cwd, env }),
    });
  }

  reviewOperations(props: ReviewOperationsLaunchProps = {}): ReviewOperations {
    const launch = ReviewOperationsLaunchPropsSchema.parse(props);
    return new DefaultReviewOperations({
      ...launch,
      cwd: launch.cwd ?? this.cwd,
      env: this.env,
    });
  }

  trackerEntityOperations(): TrackerEntityOperations {
    return new DefaultTrackerEntityOperations({
      getTracker: () => this.tracker(),
      getPrHost: () => this.prHost(),
      getPrHostFor: (repository: string) => this.prHost(undefined, repository),
      getCloneLocator: () => this.cloneLocator(),
      getConfig: () => this.config(),
      getTrackerIdentity: () => this.trackerIdentity(),
      cwd: this.cwd,
    });
  }

  private jiraConnections(): JiraConnectionSource {
    if (!this.jiraLogin) return jiraConnectionSource;
    return new ConfiguredJiraConnectionSource({ loginStore: new FileJiraLoginStore({ env: this.env }) });
  }
}

export function createFlightRules(props: FlightRulesProps = {}): FlightRules {
  return new DefaultFlightRules(props);
}
