import { type DocResolver } from "../bundled-docs/doc-resolver/doc-resolver.js";
import { type GitExecutor } from "../git/git-executor/git-executor.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../shared/config.js";
import { ConfigStore } from "../shared/config-store.js";
import { type NativeHost, type NativeInstallation } from "../plugins/native-installation/native-installation.js";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import { EvidenceLocation } from "../tasks/evidence/evidence-location.js";
import type { TaskTracker } from "../tasks/task-tracker/task-tracker.js";
import { type ToolProbe } from "../tasks/tool-probe/tool-probe.js";
import { type RepositoryReadiness } from "../tasks/readiness/repository-readiness.js";
import type { ActingIdentity } from "../github-app/acting-identity.schema.js";
import type { GitIdentity } from "../git/git-identity/git-identity.schema.js";
import { type FlightRulesProps } from "./flight-rules.schema.js";
import { type LocalDiscoveryOperations } from "../operations/local-discovery-operations.js";
import type { MappingFieldCheck } from "../tasks/ticket-shape/mapping-field-check.js";
import type { TicketShapeStore } from "../tasks/ticket-shape/ticket-shape-store.js";
import { type ConfigOperationPolicy, type GitConfigOperations } from "../operations/git-config-operations.js";
import { type ReviewOperations, type ReviewOperationsLaunchProps } from "../operations/review-operations.js";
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
export declare class DefaultFlightRules implements FlightRules {
    private readonly cwd;
    private readonly env;
    private readonly launchEnv;
    private readonly gitEnv;
    private readonly explicitConfigPath;
    private readonly hostSettings;
    private readonly explicitHost;
    private readonly actAs;
    private readonly configWritePolicy;
    private readonly githubLogin;
    private readonly jiraLogin;
    private locator;
    private untrackedRoot;
    constructor(props?: FlightRulesProps);
    configPath(): string;
    configStore(): ConfigStore;
    host(resolution?: HostResolution): NativeHost;
    installation(): NativeInstallation;
    /** Looked up once per instance. */
    mainCheckout(): string | undefined;
    cloneLocator(): CloneLocator;
    evidence(): EvidenceLocation;
    config(overrideTracker?: string): Config;
    tracker(overrideTracker?: string, actAs?: "me"): TaskTracker;
    trackerIdentity(overrideTracker?: string): string;
    prHost(overrideTracker?: string, overrideRepository?: string, actAs?: "me"): PullRequestHost;
    identity(actAs?: "me" | undefined): ActingIdentity;
    mergeCoAuthor(actAs?: "me" | undefined): GitIdentity | undefined;
    git(): GitExecutor;
    gitConfigOperations(policy?: ConfigOperationPolicy, getActAs?: () => "me" | undefined): GitConfigOperations;
    probe(): ToolProbe;
    readiness(actAs?: "me"): RepositoryReadiness;
    docs(): DocResolver;
    ticketShapes(): TicketShapeStore;
    mappingFieldCheck(): MappingFieldCheck;
    localOperations(): LocalDiscoveryOperations;
    pluginVersionCheck(): PluginVersionCheck;
    reviewOperations(props?: ReviewOperationsLaunchProps): ReviewOperations;
    trackerEntityOperations(): TrackerEntityOperations;
    private jiraConnections;
}
export declare function createFlightRules(props?: FlightRulesProps): FlightRules;
