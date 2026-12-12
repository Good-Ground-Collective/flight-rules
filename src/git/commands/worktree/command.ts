import { Command } from "commander";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { branchNamer } from "../../branch-namer/branch-namer.js";
import { NodeGitExecutor, type GitExecutor } from "../../git-executor/git-executor.js";
import { LockfilePackageInstaller } from "../../package-installer/lockfile-package-installer.js";
import type { PackageInstaller } from "../../package-installer/package-installer.js";
import { RegistryWorktreeSweeper } from "../../worktree-sweeper/registry-worktree-sweeper.js";
import type { SweepFilter } from "../../worktree-sweeper/worktree-sweep.schema.js";
import { SessionLeaseHolders } from "../../repository-lease/session-lease-holders.js";
import { MissionIdSchema, MissionScopeSchema } from "../../../hooks/mission-marker/mission-marker.schema.js";
import { GitDirWorktreeRegistry } from "../../worktree-registry/git-dir-worktree-registry.js";
import type { WorktreeRegistry } from "../../worktree-registry/worktree-registry.js";
import { WorktreeTicketSchema, type WorktreeRecord } from "../../worktree-registry/worktree-registry.schema.js";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import { LaunchTrackerIdentity } from "../../../hooks/mission-marker/launch-tracker-identity.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { EnvHostSession, type HostSession } from "../../../session-mailbox/host-session/host-session.js";
import { MissionRepositoryRecorder } from "./mission-repository-recorder.js";
import { GitRepositoryRootFinder } from "../../../hooks/mission-marker/repository-root-finder.js";
import type { Config } from "../../../shared/config.js";
import { UnknownWorktreeError, WorktreeMissionError, WorktreeHasWorkError, WorktreeRepositoryError, WorktreeBranchOptionsError } from "./worktree-errors.js";
import { TrackerTicketLifecycleAdvancer, type TicketLifecycleAdvancer } from "../../../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";
import type { TicketAdvanceResult } from "../../../tasks/ticket-lifecycle/ticket-lifecycle.schema.js";

const defaultWorktreeRoot = ".claude/worktrees";

const WorktreeCommandLocalPropsSchema = z.object({
  installer: z.custom<PackageInstaller>((value) => typeof value === "object" && value !== null).default(() => new LockfilePackageInstaller()),
  cwd: z.custom<() => string>((value) => typeof value === "function").default(() => () => process.cwd()),
  now: z.custom<() => Date>((value) => typeof value === "function").default(() => () => new Date()),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  holders: z.instanceof(SessionLeaseHolders).default(() => new SessionLeaseHolders()),
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore({ trackerIdentity: (repositoryRoot: string) => new LaunchTrackerIdentity().resolve(repositoryRoot) })),
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null).default(() => new EnvHostSession()),
  trackerIdentity: z
    .custom<() => string>((value) => typeof value === "function")
    .optional()
    .describe("The tracker the swept mission reads; a mission's live lease is matched on it, and when it cannot be resolved a live lease for the same scope and id under any tracker keeps the worktrees."),
  getAdvancer: z
    .custom<() => TicketLifecycleAdvancer>((value) => typeof value === "function")
    .optional()
    .describe("Moves the ticket to in progress once its worktree exists; without it the ticket stays where it is."),
});
export type WorktreeCommandLocalProps = z.input<typeof WorktreeCommandLocalPropsSchema>;

interface AddOptions {
  type?: string;
  scope?: string;
  description?: string;
  branch?: string;
  base: string;
  mission?: string[];
  advance: boolean;
}

interface SweepOptions {
  ticket?: string;
  mission?: string[];
}

/**
 * `worktree add` gives a ticket its own git worktree under the main
 * checkout's worktree root, on a branch cut from the freshly fetched
 * `origin/<base>`, and installs its dependencies. `worktree list` shows what
 * has been recorded for the repository. `worktree remove` takes a worktree
 * away only when nothing in it would be lost. `worktree sweep` takes a
 * mission's or a ticket's worktrees away after parking any unfinished work on a
 * local branch, and `worktree prune` clears out what no mission still holds.
 * `worktree add --mission` also records the repository on the mission's run and
 * the session's marker, once per repository.
 * Worktrees are never created
 * from, or switch to, the base branch itself.
 */
export function createWorktreeCommand(
  getConfig: () => Pick<Config, "worktreeRoot"> = () => ({}),
  localProps: WorktreeCommandLocalProps = {},
): Command {
  const local = WorktreeCommandLocalPropsSchema.parse(localProps);
  const repositoryRoots = new GitRepositoryRootFinder();
  const gitIn = (cwd: string): GitExecutor => new NodeGitExecutor({ cwd });
  const registryIn = (cwd: string): WorktreeRegistry => new GitDirWorktreeRegistry({ cwd });
  const worktree = new Command("worktree").description("give each ticket its own git worktree, created from the mission base, with dependencies installed");

  const startTicket = async (ticket: string, advance: boolean): Promise<{ ticketStatus?: TicketAdvanceResult }> => {
    if (!advance || local.getAdvancer === undefined) return {};
    let result: TicketAdvanceResult;
    try {
      result = await local.getAdvancer().advance(ticket, "started");
    } catch (error) {
      result = TrackerTicketLifecycleAdvancer.failed(ticket, "started", error);
    }
    if (result.outcome === "failed") process.stderr.write(`warning: ticket ${ticket} did not move to in progress: ${result.reason ?? "unknown error"}\n`);
    return { ticketStatus: result };
  };

  const mainCheckout = (): string => {
    const root = repositoryRoots.findMain(local.cwd());
    if (root === undefined) throw new WorktreeRepositoryError("worktrees belong to a git checkout; run this from the repository");
    return root;
  };
  const describe = (record: WorktreeRecord): Pick<WorktreeRecord, "ticket" | "path" | "branch" | "base"> => ({
    ticket: record.ticket,
    path: record.path,
    branch: record.branch,
    base: record.base,
  });

  const parseMission = (values: string[] | undefined): NonNullable<SweepFilter["mission"]> | undefined => {
    if (values === undefined) return undefined;
    const [scope, id, ...extra] = values;
    const parsed = z.object({ scope: MissionScopeSchema, id: MissionIdSchema }).safeParse({ scope, id });
    if (!parsed.success || extra.length > 0) throw new WorktreeMissionError(values);
    return parsed.data;
  };
  const trackerIdentity = (): string | undefined => {
    try {
      return local.trackerIdentity?.();
    } catch {
      return undefined;
    }
  };
  const recorder = new MissionRepositoryRecorder({ runs: local.runs, markers: local.markers, session: local.session, env: { ...local.env }, trackerIdentity });
  const sweeperIn = (main: string): RegistryWorktreeSweeper => {
    const identity = trackerIdentity();
    return new RegistryWorktreeSweeper({
      repositoryRoot: main,
      registry: registryIn(main),
      occupiedDirectories: [local.cwd()],
      ...(identity === undefined ? {} : { trackerIdentity: identity }),
    });
  };

  worktree
    .command("add")
    .description("create the ticket's worktree from origin/<base>, record it and install its dependencies; prints one JSON line")
    .argument("<ticket>", "ticket id; names the worktree directory")
    .option("--type <type>", "semantic type of the branch; required unless --branch is given")
    .option("--scope <scope>", "scope of the branch, usually the ticket id; required unless --branch is given")
    .option("--description <slug>", "branch description slug")
    .option("--branch <name>", "check out this existing branch, local or on origin, instead of naming one from --type and --scope; cannot be combined with them")
    .requiredOption("--base <base>", "branch the work starts from; fetched from origin, never checked out")
    .option("--mission <values...>", "the mission scope and id the worktree is created for, so `worktree sweep --mission` finds it; the repository is recorded on the mission so `mission stop` and the guards cover it")
    .option("--no-advance", "leave the ticket's tracker status alone instead of moving it to in progress")
    .action(async (ticketArgument: string, opts: AddOptions) => {
      const ticket = WorktreeTicketSchema.parse(ticketArgument);
      const naming = [opts.type, opts.scope, opts.description];
      if (opts.branch !== undefined && naming.some((value) => value !== undefined)) {
        throw new WorktreeBranchOptionsError("--branch checks out an existing branch and cannot be combined with --type, --scope or --description");
      }
      if (opts.branch === undefined && (opts.type === undefined || opts.scope === undefined)) {
        throw new WorktreeBranchOptionsError("give --type and --scope to name the branch, or --branch to check out an existing one");
      }
      const main = mainCheckout();
      const registry = registryIn(main);

      const existing = registry.find(ticket);
      if (existing !== undefined && existsSync(existing.path)) {
        const existingMission = parseMission(opts.mission);
        if (existingMission !== undefined) await recorder.record(existingMission, main);
        const advanced = await startTicket(ticket, opts.advance);
        process.stdout.write(JSON.stringify({ worktree: "existing", ...describe(existing), ...advanced }) + "\n");
        return;
      }

      const root = resolve(main, getConfig().worktreeRoot ?? defaultWorktreeRoot);
      const path = join(root, ticket);
      const git = gitIn(main);

      let branch: string;
      let createWorktree: () => Promise<void>;
      if (opts.branch !== undefined) {
        const existingBranch = opts.branch;
        branch = existingBranch;
        createWorktree = () => git.worktreeCheckout(path, existingBranch);
      } else {
        const { type, scope, description } = opts;
        if (type === undefined || scope === undefined) {
          throw new WorktreeBranchOptionsError("give --type and --scope to name the branch, or --branch to check out an existing one");
        }
        const named = branchNamer.name({ type, scope, ...(description === undefined ? {} : { description }) });
        branch = named;
        createWorktree = () => git.worktreeAdd(path, named, `origin/${opts.base}`);
      }

      if (existing !== undefined) await git.worktreePrune();
      await git.fetch("origin", opts.base);
      await createWorktree();
      const mission = parseMission(opts.mission);
      registry.record({ ticket, path, branch, base: opts.base, createdAt: local.now().toISOString(), ...(mission === undefined ? {} : { missionScope: mission.scope, missionId: mission.id }) });

      if (mission !== undefined) await recorder.record(mission, main);

      if (!(await git.isIgnored(path))) {
        process.stderr.write(`warning: ${root} is not gitignored; add it to .gitignore so worktrees do not show up as untracked files\n`);
      }

      const install = await local.installer.install(path);
      const advanced = await startTicket(ticket, opts.advance);
      process.stdout.write(JSON.stringify({ worktree: "added", ticket, path, branch, base: opts.base, install, ...advanced }) + "\n");
    });

  worktree
    .command("list")
    .description("print the worktrees recorded for this repository, and whether each directory still exists, as one JSON line")
    .action(() => {
      const worktrees = registryIn(mainCheckout()).list().map((record) => ({ ...record, exists: existsSync(record.path) }));
      process.stdout.write(JSON.stringify({ worktrees }) + "\n");
    });

  worktree
    .command("remove")
    .description("remove a clean worktree whose branch has no unpushed commits, and forget it; never forces")
    .argument("<ticket>", "ticket id the worktree was added for")
    .action(async (ticketArgument: string) => {
      const ticket = WorktreeTicketSchema.parse(ticketArgument);
      const main = mainCheckout();
      const registry = registryIn(main);
      const git = gitIn(main);

      const record = registry.find(ticket);
      if (record === undefined) throw new UnknownWorktreeError(ticket);

      if (!existsSync(record.path)) {
        await git.worktreePrune();
      } else {
        if (!(await git.isClean(record.path))) {
          throw new WorktreeHasWorkError({ ticket, path: record.path, reason: "has uncommitted changes" });
        }
        if ((await git.unpushedCommits(record.path, record.base)) > 0) {
          throw new WorktreeHasWorkError({ ticket, path: record.path, reason: `has commits on ${record.branch} that are not pushed` });
        }
        await git.worktreeRemove(record.path);
      }

      registry.forget(ticket);
      process.stdout.write(JSON.stringify({ worktree: "removed", ...describe(record) }) + "\n");
    });

  worktree
    .command("sweep")
    .description("remove the matching registered worktrees after parking uncommitted work on a local chore/<ticket>-park-<timestamp> branch; branches with unpushed commits are kept; never forces; prints one JSON line")
    .option("--ticket <id>", "sweep only this ticket's worktree")
    .option("--mission <values...>", "sweep only worktrees created for this mission: <scope> <id>")
    .action(async (opts: SweepOptions) => {
      const main = mainCheckout();
      const ticket = opts.ticket === undefined ? undefined : WorktreeTicketSchema.parse(opts.ticket);
      const mission = parseMission(opts.mission);
      const { holder } = local.holders.fromEnvironment(local.env);

      const result = await sweeperIn(main).sweep({ ...(ticket === undefined ? {} : { ticket }), ...(mission === undefined ? {} : { mission }) }, holder);
      process.stdout.write(JSON.stringify({ worktree: "swept", ...result }) + "\n");
    });

  worktree
    .command("prune")
    .description("forget registered worktrees whose directory is gone and sweep those whose mission lease has expired or no longer exists; prints one JSON line")
    .action(async () => {
      const main = mainCheckout();
      const { holder } = local.holders.fromEnvironment(local.env);

      const result = await sweeperIn(main).prune(holder);
      process.stdout.write(JSON.stringify({ worktree: "pruned", ...result }) + "\n");
    });

  return worktree;
}
