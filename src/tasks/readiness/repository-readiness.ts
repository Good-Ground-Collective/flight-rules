import { z } from "zod";
import { getQaRecipePath, type Config } from "../../shared/config.js";
import { EnvLoader, type Env } from "../../shared/env.js";
import type { JiraConnectionResolution } from "../jira-task-tracker/jira-connection/jira-connection-resolution.js";
import type { JiraConnection } from "../jira-task-tracker/jira-connection/jira-connection.schema.js";
import { jiraConnectionSource } from "../jira-task-tracker/jira-connection/jira-connection-source.js";
import type { TaskTracker } from "../task-tracker/task-tracker.js";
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

/** Combines existing environment checks with optional workflow evidence while preserving checks/ok consumers. */
export class NodeRepositoryReadiness implements RepositoryReadiness {
  private readonly cwd: string;
  private readonly env: Record<string, string | undefined>;
  private readonly timeoutMs: number;
  private readonly getIdentityCheck: (() => GitHubAppIdentityCheck) | undefined;

  constructor(props: z.input<typeof RepositoryReadinessPropsSchema> = {}) {
    const input = RepositoryReadinessPropsSchema.parse({
      ...props,
      env: props.env === undefined ? undefined : { ...props.env },
    });
    this.cwd = input.cwd ?? process.cwd();
    this.env = props.env ?? process.env;
    this.timeoutMs = input.timeoutMs;
    this.getIdentityCheck = input.getIdentityCheck;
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
    const diagnostics = new RedactedProbeDiagnostics({ env: this.env });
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
    let env: Env;
    let jira: JiraConnectionResolution | undefined;
    let missing: string[];
    let identityCheck: GitHubAppIdentityCheck | undefined;
    try {
      identityCheck = this.getIdentityCheck?.();
      env = new EnvLoader().load(this.env);
      jira = config.tracker === "jira" ? jiraConnectionSource.resolve(config, env) : undefined;
      missing = this.missingCredentials(jira, env, identityCheck?.actingAsApp() === true);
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
    checks.push({
      name: "credentials",
      ok: missing.length === 0,
      detail: this.credentialsDetail(missing, jira),
      ...(missing.length ? { code: "AUTHENTICATION" } : {}),
    });
    if (config.tracker === "jira" && env.jiraOauthTokenFile !== undefined)
      checks.push(await new NodeJiraTokenFileCheck({ tokenFile: env.jiraOauthTokenFile }).inspect());

    const connection = jira?.kind === "connected" ? jira.connection : undefined;
    const signInDiagnostics = connection === undefined ? undefined : new NodeJiraSignInDiagnostics({ connection });
    const tokensBefore = (await signInDiagnostics?.currentTokens()) ?? [];
    const [cloudIdChecks, reachable] = await Promise.all([
      this.inspectCloudId(connection),
      missing.length === 0
        ? this.inspectReachability(input, config, signInDiagnostics, tokensBefore)
        : {
            name: "reachable",
            ok: false,
            detail: "skipped — credentials missing",
            code: "AUTHENTICATION" as const,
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
    checks.push(
      ...(await input.probe.probe({
        repo: config.repo,
        ...(identityCheck?.actingAsApp() === true ? { skipPushProbe: true } : {}),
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
      })),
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
          ...(config.worktreeRoot === undefined ? {} : { worktreeRoot: config.worktreeRoot }),
        }).inspect(options.workflow, options.evidence)),
      );

    const redacted = (await this.buildRedactingDiagnostics(signInDiagnostics, tokensBefore)).redactChecks(checks);
    return {
      tracker: config.tracker,
      repo: config.repo,
      checks: redacted,
      ok: redacted.every((check) => check.ok || check.required === false),
      scope,
      ...(options.workflow === undefined ? {} : { workflow: options.workflow }),
    };
  }

  /** Gives an entry only under an OAuth token, and only when the site says what its cloud id is. */
  private async inspectCloudId(connection: JiraConnection | undefined): Promise<ReadinessCheck[]> {
    if (connection === undefined || !("accessToken" in connection)) return [];
    const { host, cloudId } = connection;
    const check = await new NodeJiraCloudIdCheck({ host, cloudId, timeoutMs: this.timeoutMs }).inspect();
    return check === undefined ? [] : [check];
  }

  private async inspectReachability(
    input: ReadinessInputs,
    config: Config,
    signInDiagnostics: JiraSignInDiagnostics | undefined,
    tokensBefore: string[],
  ): Promise<ReadinessCheck> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException("Tracker reachability probe timed out", "TimeoutError")),
      this.timeoutMs,
    );
    try {
      await Promise.race([
        input.tracker().ping({ signal: controller.signal }),
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
            once: true,
          }),
        ),
      ]);
      return {
        name: "reachable",
        ok: true,
        detail: `${config.repo ?? config.jiraProject} responded; write operations were not tested`,
      };
    } catch (error) {
      const redacting = await this.buildRedactingDiagnostics(signInDiagnostics, tokensBefore);
      const failure = redacting.failure("reachable", error, true);
      const remedy = failure.code === "AUTHENTICATION" ? signInDiagnostics?.refusalRemedy() : undefined;
      return remedy === undefined ? failure : { ...failure, remedy };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Reads the token again, because a token file may have been renewed since it was first read. */
  private async buildRedactingDiagnostics(
    signInDiagnostics: JiraSignInDiagnostics | undefined,
    tokensBefore: string[],
  ): Promise<RedactedProbeDiagnostics> {
    const tokensNow = (await signInDiagnostics?.currentTokens()) ?? [];
    return new RedactedProbeDiagnostics({ env: this.env, secrets: [...tokensBefore, ...tokensNow] });
  }

  private missingCredentials(jira: JiraConnectionResolution | undefined, env: Env, actingAsApp: boolean): string[] {
    if (jira === undefined) return actingAsApp || env.githubToken?.trim() ? [] : ["GITHUB_TOKEN"];
    return jira.kind === "missing" ? jira.missing.map((item) => item.name) : [];
  }

  private credentialsDetail(missing: string[], jira: JiraConnectionResolution | undefined): string {
    const state = missing.length === 0 ? "present" : `not set: ${missing.join(", ")}`;
    if (jira?.signIn === undefined) return state;
    return `${state} — Jira sign-in: ${jira.signIn.method}, from ${jira.signIn.variable}`;
  }
}
