import { Argument, Command, Option } from "commander";
import { z } from "zod";
import type { PullRequestHost } from "../../../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../../../shared/config.js";
import {
  MissionActionSchema,
  MissionStatusSchema,
  missionSettledLimit,
  missionSettleReasonLength,
  missionSubsetLimit,
  missionTrustedLoginLimit,
  type MissionItem,
  type MissionStatus,
} from "../../mission-status/mission-status.schema.js";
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

export class MissionRunError extends Error {
  override name = "MissionRunError";
}

const MissionCommandLocalPropsSchema = z.object({
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore()),
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null).default(() => new EnvHostSession()),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  cwd: z.custom<() => string>((value) => typeof value === "function").default(() => () => process.cwd()),
  now: z.custom<() => Date>((value) => typeof value === "function").default(() => () => new Date()),
});
export type MissionCommandLocalProps = z.input<typeof MissionCommandLocalPropsSchema>;

const leaseNeedsSessionReason = "no session id, so a lease would be held as a shared `unknown` holder; run this from a Claude Code or Codex session, or set CLAUDE_CODE_SESSION_ID or CODEX_SESSION_ID";
const noSessionReason = "no session id; pass <scope> <id> to stop a specific mission";

const LoginSchema = z.string().regex(/^\S{1,100}$/);
const TicketIdSchema = z.string().regex(/^\S{1,64}$/);

type ScopeKey = Pick<MissionRunKey, "scope" | "id">;

interface StartOptions {
  trust: string[];
  base?: string;
  subset?: string;
  resume?: boolean;
  session?: string;
}

/**
 * `mission status` prints a mission's classified state as JSON, with the run
 * stored for this checkout. `mission start` records the go-ahead for the
 * scope in this checkout, or with `--resume` reads back the one already
 * stored. `mission settle` records an item the run has given up on.
 * `mission stop` removes the stored run itself, so a stop clears it even where
 * no hook fires, such as in a sub-agent. The session's mission-marker hook sees
 * `mission start` and `mission stop` in the shell payload and records or clears
 * the session's marker, so a skill never handles a session id. `mission start`
 * also takes the scope's lease, which another live session holding it refuses,
 * and `mission stop` releases it, then sweeps the mission's worktrees and
 * reports what the sweep did. `mission lease acquire` and `mission lease
 * release` take and release the same scope lease for the calling session
 * without a run or a session marker, for a skill that drains a scope within one
 * turn and must not keep the session going past it.
 */
export function createMissionCommand(
  getTracker: () => TaskTracker,
  getPrHost: () => PullRequestHost,
  getConfig: () => Pick<Config, "inProgressStatus" | "inReviewStatus" | "maxTicketsInFlight"> = () => ({}),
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
  const runKey = (scope: MissionScope, id: string): MissionRunKey => {
    const repositoryRoot = local.repositoryRoots.findMain(local.cwd());
    if (repositoryRoot === undefined) throw new MissionRunError("a mission runs inside a git checkout; run this from the repository");
    return { repositoryRoot, scope, id };
  };
  const findItem = (status: MissionStatus, ticket: string): MissionItem | undefined => {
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
  const scopeLease = (key: ScopeKey) => ({ kind: "scope", scope: key.scope, id: key.id }) as const;
  const sessionHolder = (flag: string | undefined): LeaseHolder | undefined => {
    const session = local.session.resolve({ flag, env: { ...local.env } });
    if (session === undefined) return undefined;
    return holders.forSession(session.host === "codex" ? "codex" : "claude-code", session.sessionId);
  };
  const startHolder = (flag: string | undefined): LeaseHolder => {
    const holder = sessionHolder(flag);
    if (holder === undefined) {
      throw new MissionRunError("no session id; run `mission start` from a Claude Code or Codex session, or pass `--session <id>`");
    }
    return holder;
  };
  const leaseVerbHolder = (flag: string | undefined): LeaseHolder => {
    const holder = sessionHolder(flag);
    if (holder === undefined) throw new MissionRunError(leaseNeedsSessionReason);
    return holder;
  };
  const acquireScopeLease = (key: ScopeKey, holder: LeaseHolder): RepositoryLease => {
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
  const releaseScopeLease = (key: ScopeKey, holder: LeaseHolder): boolean => local.leases.release(local.cwd(), scopeLease(key), holder);
  const sweepWorktrees = async (key: MissionRunKey, holder: LeaseHolder): Promise<Record<string, unknown>> => {
    try {
      const sweeper = new RegistryWorktreeSweeper({
        repositoryRoot: key.repositoryRoot,
        registry: new GitDirWorktreeRegistry({ cwd: key.repositoryRoot }),
        leases: local.leases,
        occupiedDirectories: [local.cwd()],
      });
      const sweep = await sweeper.sweep({ mission: { scope: key.scope, id: key.id } }, holder);
      return { sweep };
    } catch (error) {
      return { sweepError: error instanceof Error ? error.message : String(error) };
    }
  };
  const storedRun = (key: MissionRunKey): MissionRun => {
    const run = local.runs.read(key);
    if (run === undefined) {
      throw new MissionRunError(`no go-ahead is stored for ${key.scope} ${key.id} in this checkout; ask for one and run \`flight-rules mission start ${key.scope} ${key.id}\``);
    }
    return run;
  };

  mission
    .command("status")
    .description("print the next action for every ticket of an epic or an initiative, and the run stored for it in this checkout, as JSON")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .exitOverride()
    .action(async (scope: string, id: string) => {
      const status = await operations.invoke("mission-status", { scope, id }, MissionStatusSchema);
      for (const warning of status.warnings) process.stderr.write(warning + "\n");
      process.stdout.write(JSON.stringify(status) + "\n");
      if (status.cycles.length > 0) {
        throw new MissionCycleError(`dependency cycle detected among tickets: ${status.cycles.map((cycle) => cycle.join(", ")).join("; ")}`);
      }
    });

  mission
    .command("start")
    .description("record the go-ahead for a mission over an epic or an initiative in this checkout, or resume the stored one, and announce it to this session")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .addOption(new Option("--trust <login>", "a review login whose threads remediation may fix; repeat for more").argParser((value: string, previous: string[]) => [...previous, value]).default([]))
    .option("--base <branch>", "the branch every ticket branches from")
    .option("--subset <ids>", "comma-separated ticket ids the go-ahead covers; omit for the whole scope")
    .option("--session <id>", "host session id that holds the lease; defaults to the host's environment")
    .option("--resume", "read back the go-ahead already stored for this scope in this checkout instead of recording a new one")
    .exitOverride()
    .action((scope: MissionScope, id: string, opts: StartOptions) => {
      const key = runKey(scope, missionId(id));
      const holder = startHolder(opts.session);
      if (opts.resume === true) {
        if (opts.trust.length > 0 || opts.base !== undefined || opts.subset !== undefined) {
          throw new MissionRunError("--resume reuses the stored go-ahead; it takes no --trust, --base or --subset");
        }
        const run = storedRun(key);
        const acquired = acquireScopeLease(key, holder);
        process.stdout.write(JSON.stringify({ mission: "resumed", scope, id: key.id, goAhead: run.goAhead, settled: run.settled, ...leaseReport(acquired) }) + "\n");
        return;
      }

      const run: MissionRun = {
        v: 1,
        ...key,
        goAhead: {
          givenAt: timestamp(),
          trustedLogins: parseList(opts.trust, LoginSchema, missionTrustedLoginLimit, "--trust login"),
          baseBranch: opts.base ?? null,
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
    .addOption(new Option("--action <action>", "the action that was attempted; the settle fails if the ticket now reports another").choices(MissionActionSchema.options))
    .option("--head <sha>", "the pull request head that was attempted, or `none`; the settle fails if the ticket now reports another")
    .exitOverride()
    .action(async (scope: MissionScope, id: string, ticket: string, opts: { reason: string; action?: string; head?: string }) => {
      const key = runKey(scope, missionId(id));
      const reason = opts.reason.trim();
      if (reason === "" || reason.length > missionSettleReasonLength) {
        throw new MissionRunError(`--reason must be 1 to ${missionSettleReasonLength} characters`);
      }
      storedRun(key);

      const status = await operations.invoke("mission-status", { scope, id: key.id }, MissionStatusSchema);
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

  mission
    .command("stop")
    .description("end the mission: remove the run stored for the scope in this checkout, or the run this session started when no scope is given, and announce the end to this session")
    .addArgument(new Argument("[scope]", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("[id]", "the epic or initiative id")
    .option("--session <id>", "host session id that holds the lease; defaults to the host's environment")
    .exitOverride()
    .action(async (scope: MissionScope | undefined, id: string | undefined, opts: { session?: string }) => {
      const holder = stopHolder(opts.session);
      if (scope !== undefined && id === undefined) throw new MissionRunError("give both the scope and its id, or neither");
      if (scope !== undefined && id !== undefined) {
        const key = runKey(scope, missionId(id));
        const cleared = local.runs.read(key) === undefined ? [] : [{ scope, id: key.id }];
        local.runs.remove(key);
        releaseScopeLease(key, holder);
        process.stdout.write(JSON.stringify({ mission: "stopped", cleared, ...(await sweepWorktrees(key, holder)) }) + "\n");
        return;
      }

      const session = local.session.resolve({ flag: opts.session, env: { ...local.env } });
      if (session === undefined) {
        process.stdout.write(JSON.stringify({ mission: "stopped", cleared: [], reason: noSessionReason }) + "\n");
        return;
      }

      const harness: SubagentHarness = session.host === "codex" ? "codex" : "claude-code";
      const marker = local.markers.read(harness, session.sessionId);
      const repositoryRoot = local.repositoryRoots.findMain(local.cwd());
      const ownsRun = marker !== undefined && repositoryRoot !== undefined && marker.repositoryRoot === repositoryRoot;
      let sweep: Record<string, unknown> = {};
      if (ownsRun) {
        const key = { repositoryRoot, scope: marker.scope, id: marker.id };
        local.runs.remove(key);
        releaseScopeLease(key, holder);
        sweep = await sweepWorktrees(key, holder);
      }
      const cleared = ownsRun ? [{ scope: marker.scope, id: marker.id }] : [];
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
      const key = { scope, id: missionId(id) };
      const holder = leaseVerbHolder(opts.session);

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
      const key = { scope, id: missionId(id) };
      const holder = leaseVerbHolder(opts.session);

      const released = releaseScopeLease(key, holder);
      process.stdout.write(JSON.stringify({ action: released ? "released" : "not held", scope, id: key.id }) + "\n");
    });

  return mission;
}

