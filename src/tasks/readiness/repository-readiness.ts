import { z } from "zod";
import {
  ChangedJiraLoginError,
  UnavailableJiraSignInServiceError,
} from "../../atlassian-sign-in/renewal/renewal-errors.js";
import { getQaRecipePath, type Config } from "../../shared/config.js";
import { EnvLoader, type Env } from "../../shared/env.js";
import { AbortableTimeLimit } from "../../shared/time-limit/abortable-time-limit.js";
import type { JiraConnectionResolution } from "../jira-task-tracker/jira-connection/jira-connection-resolution.js";
import {
  jiraConnectionSource,
  type JiraConnectionSource,
} from "../jira-task-tracker/jira-connection/jira-connection-source.js";
import type { TaskTracker, TrackerPing } from "../task-tracker/task-tracker.js";
import type { GitHubLogin } from "../../github-login/github-login.js";
import type { GitHubSignIn, GitHubTrackerSignIn } from "./github-sign-in/github-sign-in.js";
import { NodeGitHubSignIn } from "./github-sign-in/node-github-sign-in.js";
import type { ToolProbe } from "../tool-probe/tool-probe.js";
import type { QaDiscoverInput, QaInstructions } from "../qa-instructions/qa-instructions.js";
import { RedactedProbeDiagnostics } from "./probe-diagnostics.js";
import type { GitHubAppIdentityCheck } from "./app-identity-check/github-app-identity-check.js";
import { NodeWorkflowPreflight } from "./workflow-preflight.js";
import { NodeJiraTokenFileCheck } from "./jira-token-file-check/node-jira-token-file-check.js";
import { NodeJiraCloudIdCheck } from "./jira-cloud-id-check/node-jira-cloud-id-check.js";
import type { JiraSignInDiagnostics } from "./jira-sign-in-diagnostics/jira-sign-in-diagnostics.js";
import { NodeJiraSignInDiagnostics } from "./jira-sign-in-diagnostics/node-jira-sign-in-diagnostics.js";
import {
  CodeWorkflows,
  ReadinessOptionsSchema,
  type ReadinessOptions,
  type ReadinessReport,
  type ReadinessCheck,
} from "./readiness.schema.js";

const RepositoryReadinessPropsSchema = z.object({
  cwd: z.string().optional(),
  env: z.record(z.string(), z.string().optional()).optional(),
  timeoutMs: z.int().positive().max(60_000).default(10_000),
  getIdentityCheck: z
    .custom<() => GitHubAppIdentityCheck>((value) => typeof value === "function")
    .optional()
    .describe("Builds the check for the identity commands act as; omitted means the owner acts and no identity checks run."),
  githubLogin: z
    .custom<GitHubLogin>((value) => typeof value === "object" && value !== null)
    .optional()
    .describe("The gh login, which signs in a GitHub tracker when nothing ahead of it does; omitted leaves it unused."),
  jiraConnections: z
    .custom<JiraConnectionSource>((value) => typeof value === "object" && value !== null)
    .default(() => jiraConnectionSource)
    .describe("Decides how to sign in to Jira; the default does not use the saved Jira login."),
});
export interface ReadinessInputs {
  config(): Config;
  tracker(): TaskTracker;
  configPath(): string;
  probe: ToolProbe;
  finder: { discover(input: QaDiscoverInput): QaInstructions };
  options?: ReadinessOptions;
}
export interface RepositoryReadiness {
  inspect(input: ReadinessInputs): Promise<ReadinessReport>;
}

interface CredentialContext {
  identityCheck: GitHubAppIdentityCheck | undefined;
  appLogin: string | undefined;
  env: Env;
  jira: JiraConnectionResolution | undefined;
  githubSignIn: GitHubSignIn;
  trackerSignIn: GitHubTrackerSignIn | undefined;
}

/** Combines existing environment checks with optional workflow evidence while preserving checks/ok consumers. */
export class NodeRepositoryReadiness implements RepositoryReadiness {
  private readonly cwd: string;
  private readonly env: Record<string, string | undefined>;
  private readonly timeoutMs: number;
  private readonly getIdentityCheck: (() => GitHubAppIdentityCheck) | undefined;
  private readonly githubLogin: GitHubLogin | undefined;
  private readonly jiraConnections: JiraConnectionSource;

  constructor(props: z.input<typeof RepositoryReadinessPropsSchema> = {}) {
    const input = RepositoryReadinessPropsSchema.parse({
      ...props,
      env: props.env === undefined ? undefined : { ...props.env },
    });
    this.cwd = input.cwd ?? process.cwd();
    this.env = props.env ?? process.env;
    this.timeoutMs = input.timeoutMs;
    this.getIdentityCheck = input.getIdentityCheck;
    this.githubLogin = input.githubLogin;
    this.jiraConnections = input.jiraConnections;
  }

  async inspect(input: ReadinessInputs): Promise<ReadinessReport> {
    const parsed = ReadinessOptionsSchema.safeParse(input.options ?? {});
    if (!parsed.success)
      return {
        tracker: null,
        repo: null,
        checks: [
          {
            name: "runtime",
            ok: false,
            required: true,
            code: "INVALID_CONTEXT",
            detail: "Workflow or runtime evidence does not match the readiness schema",
            remedy:
              "Select a supported workflow. If supplying optional programmatic evidence, it must match WorkflowEvidenceSchema.",
          },
        ],
        ok: false,
        scope: "workflow",
      };
    const options = parsed.data;
    const scope = options.workflow === undefined ? "environment" : "workflow";
    const diagnostics = this.diagnostics();
    const checks: ReadinessCheck[] = [];
    let config: Config;
    try {
      config = input.config();
    } catch (error) {
      checks.push(diagnostics.failure("config", error, true, "CONFIGURATION"));
      return {
        tracker: null,
        repo: null,
        checks,
        ok: false,
        scope,
        ...(options.workflow === undefined ? {} : { workflow: options.workflow }),
      };
    }
    checks.push({
      name: "config",
      ok: true,
      detail: `tracker=${config.tracker} repo=${config.repo}`,
    });
    let credentialContext: CredentialContext;
    try {
      credentialContext = await this.resolveCredentialContext(config);
    } catch (error) {
      checks.push(diagnostics.failure("credentials", error, true, "CONFIGURATION"));
      return {
        tracker: config.tracker,
        repo: config.repo,
        checks,
        ok: false,
        scope,
        ...(options.workflow === undefined ? {} : { workflow: options.workflow }),
      };
    }
    const { env, jira, identityCheck, appLogin } = credentialContext;
    const credentials = this.credentialsCheck(credentialContext);
    checks.push(credentials);
    if (config.tracker === "jira" && env.jiraOauthTokenFile !== undefined)
      checks.push(await new NodeJiraTokenFileCheck({ tokenFile: env.jiraOauthTokenFile }).inspect());

    const connection = jira?.kind === "connected" ? jira.connection : undefined;
    const savedLogin = jira?.signIn?.method === "saved login";
    const signInDiagnostics =
      connection === undefined ? undefined : new NodeJiraSignInDiagnostics({ connection, savedLogin });
    const tokensBefore = (await signInDiagnostics?.currentTokens()) ?? [];
    const [cloudIdChecks, { check: reachable, ping }] = await Promise.all([
      this.inspectCloudId(jira),
      credentials.ok
        ? this.inspectReachability(input, config, signInDiagnostics, tokensBefore)
        : {
            check: {
              name: "reachable",
              ok: false,
              detail: "skipped — credentials missing",
              code: "AUTHENTICATION" as const,
            },
            ping: undefined,
          },
    ]);
    checks.push(...cloudIdChecks, reachable);

    const qaWorkflow = options.workflow === "reproduce-bug" || options.workflow === "verify-ticket";
    let qa: QaInstructions = { found: false, sources: [] };
    try {
      qa = input.finder.discover({
        from: this.cwd,
        legacyRecipePath: getQaRecipePath(config, input.configPath()),
      });
      const [nearest] = qa.sources;
      checks.push({
        name: "qa-instructions",
        ok: qa.found,
        required: qaWorkflow,
        detail:
          nearest === undefined
            ? "none found — add a QA.md or a QA section in AGENTS.md to enable the QA lane"
            : [nearest.path, ...qa.sources.slice(1).map((source) => source.path)].join(", ") +
              (nearest.legacy === true ? " (legacy recipe — migrate to QA.md)" : ""),
      });
    } catch (error) {
      checks.push(diagnostics.failure("qa-instructions", error, qaWorkflow));
    }
    const codeWorkflow = CodeWorkflows.includes(options.workflow);
    if (identityCheck !== undefined && config.repo !== undefined)
      checks.push(...(await identityCheck.inspect(config.repo, { timeoutMs: this.timeoutMs })));
    const toolChecks = await input.probe.probe({
      repo: config.repo,
      ...(appLogin === undefined ? {} : { skipPushProbe: true }),
      qaInstructionsFound:
        options.workflow === "break-down-work" || options.workflow === "remediate-review"
          ? false
          : qa.found || qaWorkflow,
      ...(options.workflow === undefined
        ? {}
        : {
            githubRequired:
              codeWorkflow ||
              options.workflow === "remediate-review" ||
              config.tracker === "github",
            pushRequired: codeWorkflow,
          }),
    });
    checks.push(
      ...toolChecks,
      this.githubSignInCheck(credentialContext, toolChecks, ping),
    );
    if (codeWorkflow && config.repo === undefined)
      checks.push({
        name: "pr:repo",
        ok: false,
        required: true,
        code: "CONFIGURATION",
        detail: "A GitHub owner/repo is required to open the PR",
        remedy: "Resolve and store the intended repository before starting work.",
      });
    if (options.workflow !== undefined)
      checks.push(
        ...(await new NodeWorkflowPreflight({
          cwd: this.cwd,
          env: this.env,
          timeoutMs: this.timeoutMs,
          getSecrets: () => this.seenSecrets(),
          ...(config.worktreeRoot === undefined ? {} : { worktreeRoot: config.worktreeRoot }),
        }).inspect(options.workflow, options.evidence)),
      );

    const redactor = (await signInDiagnostics?.redactorSince(this.env, tokensBefore)) ?? diagnostics;
    const redacted = redactor.redactChecks(checks);
    return {
      tracker: config.tracker,
      repo: config.repo,
      checks: redacted,
      ok: redacted.every((check) => check.ok || check.required === false),
      scope,
      ...(options.workflow === undefined ? {} : { workflow: options.workflow }),
    };
  }

  /** Reads which identity commands act as, the environment and the sign-ins for the configured tracker. */
  private async resolveCredentialContext(config: Config): Promise<CredentialContext> {
    const identityCheck = this.getIdentityCheck?.();
    const appLogin = identityCheck?.appLogin();

    const env = new EnvLoader().load(this.env);
    const jira = config.tracker === "jira" ? this.jiraConnections.resolve(config, env) : undefined;

    const githubSignIn = new NodeGitHubSignIn({
      env: this.env,
      ...(this.githubLogin === undefined ? {} : { githubLogin: this.githubLogin }),
      ...(appLogin === undefined ? {} : { appLogin }),
    });
    const trackerSignIn = jira === undefined ? await this.inspectTrackerSignIn(githubSignIn) : undefined;

    return { identityCheck, appLogin, env, jira, githubSignIn, trackerSignIn };
  }

  private credentialsCheck({ jira, trackerSignIn }: CredentialContext): ReadinessCheck {
    const missing = this.missingCredentials(jira, trackerSignIn);
    return {
      name: "credentials",
      ok: missing.length === 0,
      detail: this.credentialsDetail(missing, jira, trackerSignIn),
      ...(missing.length ? { code: "AUTHENTICATION" } : {}),
    };
  }

  private githubSignInCheck(
    { githubSignIn, trackerSignIn }: CredentialContext,
    toolChecks: ReadinessCheck[],
    ping: TrackerPing | undefined,
  ): ReadinessCheck {
    return githubSignIn.report({
      trackerSignIn,
      ghAuthenticated: toolChecks.some((check) => check.name === "tools:gh-auth" && check.ok),
      ping,
    });
  }

  /**
   * Gives an entry only under an OAuth token, and only when the site says what its cloud id is. The
   * saved login's cloud id came with the site, so it is not compared.
   */
  private async inspectCloudId(jira: JiraConnectionResolution | undefined): Promise<ReadinessCheck[]> {
    if (jira?.kind !== "connected" || jira.signIn.method === "saved login") return [];
    const { connection } = jira;
    if (!("accessToken" in connection)) return [];
    const { host, cloudId } = connection;
    const check = await new NodeJiraCloudIdCheck({ host, cloudId, timeoutMs: this.timeoutMs }).inspect();
    return check === undefined ? [] : [check];
  }

  /**
   * Stops waiting for the gh login's token after the time limit. `gh` is left
   * running, because stopping it while it renews a token can lose the stored login.
   */
  private async inspectTrackerSignIn(githubSignIn: GitHubSignIn): Promise<GitHubTrackerSignIn> {
    const limit = new AbortableTimeLimit({
      timeoutMs: this.timeoutMs,
      expiryMessage: `"gh auth token" did not answer within ${this.timeoutMs} ms`,
    });
    try {
      return await limit.run(() => githubSignIn.tracker());
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "TimeoutError")) throw error;
      return { source: "none", reason: `No GitHub token: ${error.message}. Set GITHUB_TOKEN.` };
    }
  }

  private async inspectReachability(
    input: ReadinessInputs,
    config: Config,
    signInDiagnostics: JiraSignInDiagnostics | undefined,
    tokensBefore: string[],
  ): Promise<{ check: ReadinessCheck; ping: TrackerPing | undefined }> {
    const unusable = signInDiagnostics?.savedLoginFailure();
    if (unusable !== undefined) {
      const code = this.savedLoginFailureCode(unusable);
      return { check: this.diagnostics().failure("reachable", unusable, true, code), ping: undefined };
    }

    const limit = new AbortableTimeLimit({
      timeoutMs: this.timeoutMs,
      expiryMessage: "Tracker reachability probe timed out",
    });
    try {
      const ping = await limit.run((signal) => input.tracker().ping({ signal }));
      return {
        check: {
          name: "reachable",
          ok: true,
          detail: `${config.repo ?? config.jiraProject} responded; write operations were not tested`,
        },
        ping: ping ?? {},
      };
    } catch (error) {
      const redacting = (await signInDiagnostics?.redactorSince(this.env, tokensBefore)) ?? this.diagnostics();
      const failure = redacting.failure("reachable", error, true);
      const remedy = failure.code === "AUTHENTICATION" ? signInDiagnostics?.refusalRemedy() : undefined;
      return { check: remedy === undefined ? failure : { ...failure, remedy }, ping: undefined };
    }
  }

  /** An outage of the sign-in service, or a login replaced during a renewal, is no fault of the credentials. */
  private savedLoginFailureCode(error: Error): string {
    if (error instanceof UnavailableJiraSignInServiceError) return "NETWORK";
    if (error instanceof ChangedJiraLoginError) return "UNKNOWN";
    return "AUTHENTICATION";
  }

  private diagnostics(): RedactedProbeDiagnostics {
    return new RedactedProbeDiagnostics({ env: this.env, getSecrets: () => this.seenSecrets() });
  }

  private seenSecrets(): string[] {
    return this.githubLogin?.seenSecrets() ?? [];
  }

  private missingCredentials(
    jira: JiraConnectionResolution | undefined,
    trackerSignIn: GitHubTrackerSignIn | undefined,
  ): string[] {
    if (trackerSignIn?.source === "none") return ["GITHUB_TOKEN"];
    return jira?.kind === "missing" ? jira.missing.map((item) => item.name) : [];
  }

  private credentialsDetail(
    missing: string[],
    jira: JiraConnectionResolution | undefined,
    trackerSignIn: GitHubTrackerSignIn | undefined,
  ): string {
    if (trackerSignIn?.source === "none" && trackerSignIn.reason !== undefined) return trackerSignIn.reason;
    const state = missing.length === 0 ? "present" : `not set: ${missing.join(", ")}`;
    if (jira?.kind === "missing" && jira.insteadOfToken !== undefined) return `${state}; ${jira.insteadOfToken}`;
    if (jira?.signIn === undefined) return state;
    const from = "variable" in jira.signIn ? `, from ${jira.signIn.variable}` : "";
    return `${state} — Jira sign-in: ${jira.signIn.method}${from}`;
  }
}
