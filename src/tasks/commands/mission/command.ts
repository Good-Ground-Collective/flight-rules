import { Argument, Command, Option } from "commander";
import { z } from "zod";
import type { PullRequestHost } from "../../../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../../../shared/config.js";
import {
  missionActionSchema,
  missionBaseLimit,
  missionIdLimit,
  missionRepositoryEntryLength,
  missionSnapshotSchema,
  missionSettledLimit,
  missionSettleReasonLength,
  missionSubsetLimit,
  missionTrustedLoginLength,
  missionTrustedLoginLimit,
  type MissionItem,
  type MissionSnapshot,
} from "@good-ground-collective/agentic-communication-standards";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import { DefaultTrackerReadOperations } from "../../../operations/tracker-read-operations.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";
import { MissionIdSchema, MissionScopeSchema, type MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import { EnvHostSession, type HostSession } from "../../../session-mailbox/host-session/host-session.js";
import type { SubagentHarness } from "../../../hooks/subagent-status/subagent-status.js";
import { GitRepositoryRootFinder } from "../../../hooks/mission-marker/repository-root-finder.js";
import { MissionRunStore } from "../../mission-run/mission-run-store.js";
import { MissionSweepTargets, type MissionSweepTarget } from "../../mission-run/mission-sweep-targets.js";
import { MissionRunError } from "../../mission-run/mission-run-error.js";
import { MissionQuestionStore } from "../../mission-question/mission-question-store.js";
import { MissionQuestionError } from "../../mission-question/mission-question-error.js";
import { MissionQuestionSchema, missionQuestionAsksLength, type MissionQuestion } from "../../mission-question/mission-question.schema.js";
import { LaunchTrackerIdentity } from "../../../hooks/mission-marker/launch-tracker-identity.js";
import { createFlightRules } from "../../../flight-rules/flight-rules.js";
import type { MissionRun, MissionRunKey } from "../../mission-run/mission-run.schema.js";
import { RepositoryLeaseStore } from "../../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../../git/repository-lease/session-lease-holders.js";
import { GitDirWorktreeRegistry } from "../../../git/worktree-registry/git-dir-worktree-registry.js";
import { RegistryWorktreeSweeper } from "../../../git/worktree-sweeper/registry-worktree-sweeper.js";
import { scopeLeaseTtlMs, type LeaseHolder, type RepositoryLease } from "../../../git/repository-lease/repository-lease.schema.js";

export class InvalidMissionIdError extends Error {
  override name = "InvalidMissionIdError";
}

export class MissionCycleError extends Error {
  override name = "MissionCycleError";
}

export { MissionRunError, MissionQuestionError };

const MissionCommandLocalPropsSchema = z.object({
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore({ trackerIdentity: (repositoryRoot: string) => new LaunchTrackerIdentity().resolve(repositoryRoot) })),
  questions: z.instanceof(MissionQuestionStore).default(() => new MissionQuestionStore()),
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
  trackerIdentity: z
    .custom<() => string>((value) => typeof value === "function")
    .default(() => () => createFlightRules().trackerIdentity())
    .describe("The tracker a mission is keyed by, `github:owner/repo` or `jira:<host>`"),
  directoryTrackerIdentity: z
    .custom<(directory: string) => string | undefined>((value) => typeof value === "function")
    .default(() => (directory: string) => new LaunchTrackerIdentity().resolve(directory))
    .describe("The tracker a directory reads, used to key the mission of a marker written before markers recorded their tracker"),
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null).default(() => new EnvHostSession()),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  cwd: z.custom<() => string>((value) => typeof value === "function").default(() => () => process.cwd()),
  now: z.custom<() => Date>((value) => typeof value === "function").default(() => () => new Date()),
});
export type MissionCommandLocalProps = z.input<typeof MissionCommandLocalPropsSchema>;

export const missingSessionIdMessage = "no session id; run this from a Claude Code or Codex session, or pass `--session <id>`";
const noSessionReason = "no session id; pass <scope> <id> to stop a specific mission";

const LoginSchema = z.string().min(1).max(missionTrustedLoginLength).regex(/^\S+$/);
const TicketIdSchema = z.string().min(1).max(missionIdLimit).regex(/^\S+$/);

const BaseSpecSchema = z.string().regex(/^[^/\s=]+\/[^/\s=]+=\S{1,256}$/);

interface StartOptions {
  trust: string[];
  base: string[];
  subset?: string;
  resume?: boolean;
  session?: string;
}

/**
 * A mission is identified by the tracker it reads, its scope and its id, so
 * every command runs from any directory, inside a git checkout or not. A run
 * stored before that, under the checkout it started in, is found through the
 * checkout the command runs in or by scanning, and adopted under the new key.
 * `mission status` prints a mission's classified state as JSON, with the run
 * stored for it. `mission start` records the go-ahead for the
 * scope, or with `--resume` reads back the one already stored. `mission settle` records an item the run has given up on.
 * `mission question` records, lists and closes the questions put to a person
 * while the mission runs, in a file of their own that `start` and `stop` leave
 * alone. `mission stop` removes the stored run itself, so a stop clears it even where
 * no hook fires, such as in a sub-agent. The session's mission-marker hook sees
 * `mission start` and `mission stop` in the shell payload and records or clears
 * the session's marker, so a skill never handles a session id. `mission start`
 * also takes the scope's lease, which another live session holding it refuses,
 * and `mission stop` releases it, then sweeps the mission's worktrees in every
 * repository the run recorded, and reports what each sweep did, an error in one
 * not stopping the others. `mission lease acquire` and `mission lease
 * release` take and release the same scope lease for the calling session
 * without a run or a session marker, for a skill that drains a scope within one
 * turn and must not keep the session going past it.
 */
export function createMissionCommand(
  getTracker: () => TaskTracker,
  getPrHost: () => PullRequestHost,
  getConfig: () => Pick<Config, "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight"> = () => ({}),
  registry?: OperationRegistry,
  localProps: MissionCommandLocalProps = {},
): Command {
  const local = MissionCommandLocalPropsSchema.parse(localProps);
  const mission = new Command("mission").description("read a mission's status, record its go-ahead and settled items, and mark its start and end for this session");
  const operations = new RegistryCommandOperationClient({
    registry: registry ?? new DefaultTrackerReadOperations({ getTracker, getPrHost, getConfig }).registry(),
  });

  const holders = new SessionLeaseHolders({ session: local.session });
  const timestamp = (): string => local.now().toISOString().replace(/\.\d{3}Z$/, "Z");
  const missionId = (id: string): string => {
    const parsed = MissionIdSchema.safeParse(id);
    if (!parsed.success) throw new InvalidMissionIdError(`Invalid mission id "${id}": use letters, digits, ".", "_" and "-"`);
    return parsed.data;
  };
  const runKey = (scope: MissionScope, id: string): MissionRunKey => ({ trackerIdentity: local.trackerIdentity(), scope, id });
  const launchRepository = (): string | undefined => local.repositoryRoots.findMain(local.cwd());
  const parseBases = (values: string[]): Pick<MissionRun["goAhead"], "baseBranch" | "bases"> => {
    const bases: Record<string, string> = {};
    const bare: string[] = [];
    for (const value of values.map((entry) => entry.trim())) {
      if (!BaseSpecSchema.safeParse(value).success) {
        if (value.includes("=")) throw new MissionRunError(`invalid --base "${value}": use \`owner/repo=branch\` for a repository's own base, or a bare branch name`);
        bare.push(value);
        continue;
      }
      const separator = value.indexOf("=");
      if (separator > missionRepositoryEntryLength) throw new MissionRunError(`invalid --base "${value}": the repository is at most ${missionRepositoryEntryLength} characters`);
      bases[value.slice(0, separator).toLowerCase()] = value.slice(separator + 1);
    }

    if (Object.keys(bases).length > missionBaseLimit) throw new MissionRunError(`give --base for at most ${missionBaseLimit} repositories: got ${Object.keys(bases).length}`);
    if (bare.length > 1) throw new MissionRunError(`give at most one --base without a repository, and \`owner/repo=branch\` for each repository with its own: got ${bare.join(", ")}`);

    const [baseBranch] = bare;
    if (baseBranch !== undefined && (baseBranch === "" || baseBranch.length > 256)) throw new MissionRunError("--base must be 1 to 256 characters");
    return { baseBranch: baseBranch ?? null, bases };
  };
  const findItem = (status: MissionSnapshot, ticket: string): MissionItem | undefined => {
    const buckets = [status.startable, status.inFlight, status.mergeable, status.awaitingHuman, status.blocked, status.done];
    return buckets.flat().find((item) => item.ticket.id === ticket);
  };
  const parseList = (values: string[], schema: z.ZodType<string>, limit: number, label: string, requireOne = false): string[] => {
    const list = [...new Set(values.map((value) => value.trim()).filter((value) => value !== ""))];
    for (const value of list) {
      if (!schema.safeParse(value).success) throw new MissionRunError(`invalid ${label} "${value}"`);
    }
    if (requireOne && list.length === 0) throw new MissionRunError(`${label} list is empty`);
    if (list.length > limit) throw new MissionRunError(`at most ${limit} values for ${label}`);
    return list;
  };
  const scopeLease = (key: MissionRunKey) => ({ kind: "scope", trackerIdentity: key.trackerIdentity, scope: key.scope, id: key.id }) as const;
  const sessionHolder = (flag: string | undefined): LeaseHolder | undefined => {
    const session = local.session.resolve({ flag, env: { ...local.env } });
    if (session === undefined) return undefined;
    return holders.forSession(session.host === "codex" ? "codex" : "claude-code", session.sessionId);
  };
  const requireSessionHolder = (flag: string | undefined): LeaseHolder => {
    const holder = sessionHolder(flag);
    if (holder === undefined) throw new MissionRunError(missingSessionIdMessage);
    return holder;
  };
  const acquireScopeLease = (key: MissionRunKey, holder: LeaseHolder): RepositoryLease => {
    const result = local.leases.acquire(local.cwd(), scopeLease(key), holder, scopeLeaseTtlMs);
    if (!result.acquired) {
      throw new MissionRunError(
        `${key.scope} ${key.id} is already being run by ${holders.describeHolder(result.lease)}; wait for it to expire or run \`flight-rules mission stop ${key.scope} ${key.id}\` in that session`,
      );
    }
    return result.lease;
  };
  const leaseReport = (lease: RepositoryLease) => ({ lease: { ...lease.holder, expiresAt: lease.expiresAt } });
  const stopHolder = (flag: string | undefined): LeaseHolder => sessionHolder(flag) ?? holders.fromEnvironment(local.env).holder;
  const releaseScopeLease = (key: MissionRunKey, holder: LeaseHolder): boolean => local.leases.release(local.cwd(), scopeLease(key), holder);
  const sweepRepository = async (key: MissionRunKey, repositoryRoot: string, holder: LeaseHolder): Promise<Record<string, unknown>> => {
    try {
      const sweeper = new RegistryWorktreeSweeper({
        repositoryRoot,
        registry: new GitDirWorktreeRegistry({ cwd: repositoryRoot }),
        leases: local.leases,
        trackerIdentity: key.trackerIdentity,
        occupiedDirectories: [local.cwd()],
      });
      const sweep = await sweeper.sweep({ mission: { scope: key.scope, id: key.id } }, holder);
      return { sweep };
    } catch (error) {
      return { sweepError: error instanceof Error ? error.message : String(error) };
    }
  };
  const sweepWorktrees = async (key: MissionRunKey, targets: MissionSweepTarget[], holder: LeaseHolder): Promise<Record<string, unknown>> => {
    if (targets.length === 0) return {};
    const [only] = targets;
    if (targets.length === 1 && only !== undefined) return sweepRepository(key, only.mainCheckout, holder);

    const sweeps: Record<string, unknown>[] = [];
    for (const target of targets) {
      sweeps.push({ mainCheckout: target.mainCheckout, ...(target.repository === undefined ? {} : { repository: target.repository }), ...(await sweepRepository(key, target.mainCheckout, holder)) });
    }
    return { sweeps };
  };
  const storedRun = (key: MissionRunKey): MissionRun => {
    const run = local.runs.read(key, launchRepository());
    if (run === undefined) {
      throw new MissionRunError(`no go-ahead is stored for ${key.scope} ${key.id}; ask for one and run \`flight-rules mission start ${key.scope} ${key.id}\``);
    }
    return run;
  };

  mission
    .command("status")
    .description("print the next action for every ticket of an epic or an initiative, and the run stored for it, as JSON")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .exitOverride()
    .action(async (scope: string, id: string) => {
      const status = await operations.invoke("mission-status", { scope, id }, missionSnapshotSchema);
      for (const warning of status.warnings) process.stderr.write(warning + "\n");
      process.stdout.write(JSON.stringify(status) + "\n");
      if (status.cycles.length > 0) {
        throw new MissionCycleError(`dependency cycle detected among tickets: ${status.cycles.map((cycle) => cycle.join(", ")).join("; ")}`);
      }
    });

  mission
    .command("start")
    .description("record the go-ahead for a mission over an epic or an initiative, or resume the stored one, and announce it to this session")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .addOption(new Option("--trust <login>", "a review login whose threads remediation may fix; repeat for more").argParser((value: string, previous: string[]) => [...previous, value]).default([]))
    .addOption(
      new Option("--base <branch>", "the branch every repository branches from, or `owner/repo=branch` for one repository's own; repeat for more")
        .argParser((value: string, previous: string[]) => [...previous, value])
        .default([]),
    )
    .option("--subset <ids>", "comma-separated ticket ids the go-ahead covers; omit for the whole scope")
    .option("--session <id>", "host session id that holds the lease; defaults to the host's environment")
    .option("--resume", "read back the go-ahead already stored for this scope instead of recording a new one")
    .exitOverride()
    .action((scope: MissionScope, id: string, opts: StartOptions) => {
      const key = runKey(scope, missionId(id));
      const holder = requireSessionHolder(opts.session);
      if (opts.resume === true) {
        if (opts.trust.length > 0 || opts.base.length > 0 || opts.subset !== undefined) {
          throw new MissionRunError("--resume reuses the stored go-ahead; it takes no --trust, --base or --subset");
        }
        const run = storedRun(key);
        const acquired = acquireScopeLease(key, holder);
        process.stdout.write(JSON.stringify({ mission: "resumed", scope, id: key.id, goAhead: run.goAhead, settled: run.settled, ...leaseReport(acquired) }) + "\n");
        return;
      }

      const previous = local.runs.readIfUnambiguous(key, launchRepository());
      const run: MissionRun = {
        v: 2,
        ...key,
        ...(previous?.repositories === undefined ? {} : { repositories: previous.repositories }),
        goAhead: {
          givenAt: timestamp(),
          trustedLogins: parseList(opts.trust, LoginSchema, missionTrustedLoginLimit, "--trust login"),
          ...parseBases(opts.base),
          subset: opts.subset === undefined ? null : parseList(opts.subset.split(","), TicketIdSchema, missionSubsetLimit, "--subset ticket id", true),
        },
        settled: [],
      };
      const acquired = acquireScopeLease(key, holder);
      local.runs.write(run);
      process.stdout.write(JSON.stringify({ mission: "started", scope, id: key.id, goAhead: run.goAhead, ...leaseReport(acquired) }) + "\n");
    });

  mission
    .command("settle")
    .description("record that this run has given up on a ticket's current item, so `next` leaves it out until its action or pull request head changes")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .argument("<ticket>", "the ticket id")
    .requiredOption("--reason <text>", `why the item is settled, at most ${missionSettleReasonLength} characters`)
    .addOption(new Option("--action <action>", "the action that was attempted; the settle fails if the ticket now reports another").choices(missionActionSchema.options))
    .option("--head <sha>", "the pull request head that was attempted, or `none`; the settle fails if the ticket now reports another")
    .exitOverride()
    .action(async (scope: MissionScope, id: string, ticket: string, opts: { reason: string; action?: string; head?: string }) => {
      const key = runKey(scope, missionId(id));
      const reason = opts.reason.trim();
      if (reason === "" || reason.length > missionSettleReasonLength) {
        throw new MissionRunError(`--reason must be 1 to ${missionSettleReasonLength} characters`);
      }
      storedRun(key);

      const status = await operations.invoke("mission-status", { scope, id: key.id }, missionSnapshotSchema);
      const item = findItem(status, ticket);
      if (item === undefined) throw new MissionRunError(`ticket ${ticket} is not listed in ${scope} ${key.id}`);
      const head = item.pr?.headSha ?? null;
      const expectedHead = opts.head === undefined ? head : opts.head === "none" ? null : opts.head;
      if ((opts.action !== undefined && opts.action !== item.action) || expectedHead !== head) {
        throw new MissionRunError(`ticket ${ticket} now reports ${item.action} at ${head ?? "no pull request"}, not what was attempted; re-read mission status instead of settling`);
      }

      const run = storedRun(key);
      const entry = { ticket, action: item.action, headSha: head, reason, settledAt: timestamp() };
      const settled = [...run.settled.filter((existing) => existing.ticket !== ticket), entry];
      if (settled.length > missionSettledLimit) throw new MissionRunError(`a run keeps at most ${missionSettledLimit} settled items`);
      local.runs.write({ ...run, settled });
      process.stdout.write(JSON.stringify({ mission: "settled", scope, id: key.id, settled: entry }) + "\n");
    });

  const question = mission.command("question").description("record, list and close the questions this mission has put to a person, so a question that is still open is not asked twice");
  const questionKey = (scope: MissionScope, id: string): MissionRunKey => runKey(scope, missionId(id));

  question
    .command("add")
    .description("record a question that was just asked; adding an id that is already recorded replaces its entry")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .argument("<question-id>", "the id `ask_human` or `flight-rules ask` gave the question")
    .addOption(new Option("--route <route>", "how the question was asked").choices(MissionQuestionSchema.shape.route.options).makeOptionMandatory())
    .requiredOption("--asks <text>", `what was asked, at most ${missionQuestionAsksLength} characters`)
    .option("--ticket <ticket>", "the ticket the question is about; leave out for a question about the whole mission")
    .option("--session <id>", "host session that asked; defaults to the host's environment")
    .exitOverride()
    .action((scope: MissionScope, id: string, questionId: string, opts: { route: MissionQuestion["route"]; asks: string; ticket?: string; session?: string }) => {
      const key = questionKey(scope, id);
      const session = local.session.resolve({ flag: opts.session, env: { ...local.env } });
      const entry = MissionQuestionSchema.safeParse({
        questionId,
        route: opts.route,
        ticket: opts.ticket === undefined ? null : opts.ticket.trim(),
        asks: opts.asks.trim(),
        sessionId: session?.sessionId ?? null,
        askedAt: timestamp(),
      });
      if (!entry.success) throw new MissionQuestionError(`invalid question: ${entry.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`);

      local.questions.add(key, entry.data);
      process.stdout.write(JSON.stringify({ question: "recorded", scope, id: key.id, entry: entry.data }) + "\n");
    });

  question
    .command("list")
    .description("print the open questions recorded for the mission, oldest first, as JSON")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .exitOverride()
    .action((scope: MissionScope, id: string) => {
      const key = questionKey(scope, id);
      process.stdout.write(JSON.stringify({ questions: local.questions.list(key), scope, id: key.id }) + "\n");
    });

  question
    .command("close")
    .description("remove a question that was answered or dropped; fails when the id is not recorded")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .argument("<question-id>", "the id the question was recorded under")
    .exitOverride()
    .action((scope: MissionScope, id: string, questionId: string) => {
      const key = questionKey(scope, id);
      const closed = local.questions.close(key, questionId);
      process.stdout.write(JSON.stringify({ question: "closed", scope, id: key.id, entry: closed }) + "\n");
    });

  mission
    .command("stop")
    .description("end the mission: remove the run stored for the scope, or the run this session started when no scope is given, and announce the end to this session")
    .addArgument(new Argument("[scope]", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("[id]", "the epic or initiative id")
    .option("--session <id>", "host session id that holds the lease; defaults to the host's environment")
    .exitOverride()
    .action(async (scope: MissionScope | undefined, id: string | undefined, opts: { session?: string }) => {
      const holder = stopHolder(opts.session);
      if (scope !== undefined && id === undefined) throw new MissionRunError("give both the scope and its id, or neither");
      if (scope !== undefined && id !== undefined) {
        const key = runKey(scope, missionId(id));
        const repositoryRoot = launchRepository();
        const run = local.runs.read(key, repositoryRoot);
        const cleared = run === undefined ? [] : [{ scope, id: key.id }];
        local.runs.remove(key, repositoryRoot);
        releaseScopeLease(key, holder);
        process.stdout.write(JSON.stringify({ mission: "stopped", cleared, ...(await sweepWorktrees(key, MissionSweepTargets.of(repositoryRoot, run?.repositories), holder)) }) + "\n");
        return;
      }

      const session = local.session.resolve({ flag: opts.session, env: { ...local.env } });
      if (session === undefined) {
        process.stdout.write(JSON.stringify({ mission: "stopped", cleared: [], reason: noSessionReason }) + "\n");
        return;
      }

      const harness: SubagentHarness = session.host === "codex" ? "codex" : "claude-code";
      const marker = local.markers.read(harness, session.sessionId);
      let sweep: Record<string, unknown> = {};
      if (marker !== undefined) {
        const markerDirectory = marker.launchDir ?? marker.repositoryRoot;
        const markerTracker = markerDirectory === undefined ? undefined : local.directoryTrackerIdentity(markerDirectory);
        const key = { trackerIdentity: marker.trackerIdentity ?? markerTracker ?? local.trackerIdentity(), scope: marker.scope, id: marker.id };
        const repositoryRoot = marker.repositoryRoot ?? launchRepository();
        const run = local.runs.readIfUnambiguous(key, repositoryRoot);
        local.runs.remove(key, repositoryRoot);
        releaseScopeLease(key, holder);
        sweep = await sweepWorktrees(key, MissionSweepTargets.of(repositoryRoot, marker.repositories, run?.repositories), holder);
      }
      const cleared = marker === undefined ? [] : [{ scope: marker.scope, id: marker.id }];
      process.stdout.write(JSON.stringify({ mission: "stopped", cleared, ...sweep }) + "\n");
    });

  const lease = mission.command("lease").description("take or release a scope's lease for this session without starting a mission run or arming the session's mission marker");

  lease
    .command("acquire")
    .description("take the scope's lease for this session, or renew it when this session already holds it; refused while another live session holds it")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .option("--session <id>", "host session id that holds the lease; defaults to the host's environment")
    .exitOverride()
    .action((scope: MissionScope, id: string, opts: { session?: string }) => {
      const key = runKey(scope, missionId(id));
      const holder = requireSessionHolder(opts.session);

      const acquired = acquireScopeLease(key, holder);
      process.stdout.write(JSON.stringify({ action: "acquired", scope, id: key.id, ...leaseReport(acquired) }) + "\n");
    });

  lease
    .command("release")
    .description("release the scope's lease when this session holds it; a lease another session holds is left alone")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .option("--session <id>", "host session id that holds the lease; defaults to the host's environment")
    .exitOverride()
    .action((scope: MissionScope, id: string, opts: { session?: string }) => {
      const key = runKey(scope, missionId(id));
      const holder = requireSessionHolder(opts.session);

      const released = releaseScopeLease(key, holder);
      process.stdout.write(JSON.stringify({ action: released ? "released" : "not held", scope, id: key.id }) + "\n");
    });

  return mission;
}

