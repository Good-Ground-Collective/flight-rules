import { existsSync, realpathSync } from "node:fs";
import { relative, resolve, isAbsolute } from "node:path";
import { z } from "zod";
import { DefaultCommitMessageBuilder, type CommitMessageBuilder } from "../commit-message-builder/commit-message-builder.js";
import { NodeGitExecutor, type GitExecutor } from "../git-executor/git-executor.js";
import { RepositoryLeaseStore } from "../repository-lease/repository-lease-store.js";
import type { LeaseHolder, RepositoryLease } from "../repository-lease/repository-lease.schema.js";
import type { WorktreeRegistry } from "../worktree-registry/worktree-registry.js";
import type { WorktreeRecord } from "../worktree-registry/worktree-registry.schema.js";
import { SessionPresenceStore } from "../../hooks/session-presence/session-presence-store.js";
import { MissionScopeSchema } from "../../hooks/mission-marker/mission-marker.schema.js";
import { SweepFilterSchema, type PruneResult, type SweepFilter, type SweepResult } from "./worktree-sweep.schema.js";
import type { WorktreeSweeper } from "./worktree-sweeper.js";

const RegistryWorktreeSweeperPropsSchema = z.object({
  repositoryRoot: z.string().min(1).describe("The main checkout; leases and the registry are kept in its git dir"),
  registry: z.custom<WorktreeRegistry>((value) => typeof value === "object" && value !== null),
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  trackerIdentity: z.string().min(1).optional().describe("The tracker the swept mission reads; without it, a live lease on the scope and id held for any tracker keeps the worktrees"),
  commitMessages: z
    .custom<CommitMessageBuilder>((value) => typeof value === "object" && value !== null)
    .default(() => new DefaultCommitMessageBuilder({ binPath: process.argv[1] ?? "" })),
  occupiedDirectories: z.array(z.string()).default(() => [process.cwd()]).describe("Directories the caller is working in; a worktree containing one is never removed"),
  sessions: z.instanceof(SessionPresenceStore).default(() => new SessionPresenceStore()).describe("Where other live sessions on this host record their directories; a worktree containing one is never removed"),
});
export type RegistryWorktreeSweeperProps = z.input<typeof RegistryWorktreeSweeperPropsSchema>;

/**
 * Sweeps the worktrees recorded in a `WorktreeRegistry`. Dirty work, untracked
 * files included, is committed to a local `chore/<ticket>-park-<timestamp>`
 * branch through `NodeGitExecutor`, never pushed. A failed park returns the
 * worktree to its original branch and deletes the empty park branch. Removal
 * never forces, so git itself is the last guard against losing anything; a worktree that cannot be
 * removed is reported as skipped and left registered.
 */
export class RegistryWorktreeSweeper implements WorktreeSweeper {
  private readonly repositoryRoot: string;
  private readonly registry: WorktreeRegistry;
  private readonly leases: RepositoryLeaseStore;
  private readonly trackerIdentity: string | undefined;
  private readonly commitMessages: CommitMessageBuilder;
  private readonly occupiedDirectories: string[];
  private readonly sessions: SessionPresenceStore;
  private readonly main: GitExecutor;

  constructor(props: RegistryWorktreeSweeperProps) {
    const parsed = RegistryWorktreeSweeperPropsSchema.parse(props);
    this.repositoryRoot = parsed.repositoryRoot;
    this.registry = parsed.registry;
    this.leases = parsed.leases;
    this.trackerIdentity = parsed.trackerIdentity;
    this.commitMessages = parsed.commitMessages;
    this.occupiedDirectories = parsed.occupiedDirectories;
    this.sessions = parsed.sessions;
    this.main = new NodeGitExecutor({ cwd: parsed.repositoryRoot });
  }

  async sweep(filter: SweepFilter, caller: LeaseHolder): Promise<SweepResult> {
    const { ticket, mission } = SweepFilterSchema.parse(filter);
    const records = this.registry.list().filter((record) => {
      if (ticket !== undefined && record.ticket !== ticket) return false;
      return mission === undefined || (record.missionScope === mission.scope && record.missionId === mission.id);
    });
    return this.sweepRecords(records, caller);
  }

  async prune(caller: LeaseHolder): Promise<PruneResult> {
    const records = this.registry.list();
    const gone = records.filter((record) => !existsSync(record.path));
    for (const record of gone) this.registry.forget(record.ticket);
    if (gone.length > 0) await this.main.worktreePrune();

    const abandoned = records.filter((record) => existsSync(record.path) && this.hasMission(record) && this.liveLease(record) === undefined);
    return { forgotten: gone.map((record) => ({ ticket: record.ticket, path: record.path })), sweep: await this.sweepRecords(abandoned, caller) };
  }

  private async sweepRecords(records: WorktreeRecord[], caller: LeaseHolder): Promise<SweepResult> {
    const result: SweepResult = { removed: [], parked: [], kept: [], skipped: [] };
    const occupied = [...this.occupiedDirectories, ...this.sessions.activeDirectories()];
    for (const record of records) {
      const blocker = this.blockerFor(record, caller, occupied);
      if (blocker !== undefined) {
        result.skipped.push({ ticket: record.ticket, path: record.path, reason: blocker });
        continue;
      }
      await this.sweepOne(record, result);
    }
    return result;
  }

  private async sweepOne(record: WorktreeRecord, result: SweepResult): Promise<void> {
    if (!existsSync(record.path)) {
      await this.main.worktreePrune();
      this.registry.forget(record.ticket);
      result.removed.push({ ticket: record.ticket, path: record.path, branch: record.branch });
      return;
    }

    try {
      const inside = new NodeGitExecutor({ cwd: record.path });
      const branch = await inside.getCurrentBranch();
      const unpushed = await this.main.unpushedCommits(record.path, record.base);
      const changed = await this.main.changedPaths(record.path);

      if (changed.length > 0) {
        result.parked.push({ ticket: record.ticket, branch: await this.parkChanges(inside, record, branch, changed), parkedFrom: branch });
      } else if (branch === "HEAD" && unpushed > 0) {
        result.parked.push({ ticket: record.ticket, branch: await this.startParkBranch(inside, record), parkedFrom: branch });
      }
      if (branch !== "HEAD" && unpushed > 0) result.kept.push({ ticket: record.ticket, branch, unpushedCommits: unpushed });

      await this.main.worktreeRemove(record.path);
      this.registry.forget(record.ticket);
      result.removed.push({ ticket: record.ticket, path: record.path, branch: record.branch });
    } catch (error) {
      result.skipped.push({ ticket: record.ticket, path: record.path, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  private async parkChanges(inside: GitExecutor, record: WorktreeRecord, from: string, changed: string[]): Promise<string> {
    const parkBranch = await this.startParkBranch(inside, record);
    try {
      await inside.stage(changed);
      await inside.commit({
        message: this.commitMessages.build({ type: "chore", scope: record.ticket.slice(0, 32), description: "park unverified work", body: `Parked from ${from} when its worktree was swept.`, footers: [] }),
        files: changed,
      });
    } catch (error) {
      await inside.abandonBranch(parkBranch, from);
      throw error;
    }
    return parkBranch;
  }

  private startParkBranch(inside: GitExecutor, record: WorktreeRecord): Promise<string> {
    return inside.checkout({ type: "chore", scope: record.ticket, description: `park-${this.stamp(new Date())}` });
  }

  private stamp(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, "").replace(/[-:T]/g, "");
  }

  private blockerFor(record: WorktreeRecord, caller: LeaseHolder, occupied: string[]): string | undefined {
    const lease = this.liveLease(record);
    if (lease !== undefined && !this.leases.isHeldBy(lease, caller)) {
      return `mission ${record.missionScope} ${record.missionId} is held by session ${lease.holder.sessionId} until ${lease.expiresAt}`;
    }
    if (occupied.some((directory) => this.isInside(record.path, directory))) {
      return "a session is working inside it";
    }
    return undefined;
  }

  private hasMission(record: WorktreeRecord): boolean {
    return MissionScopeSchema.safeParse(record.missionScope).success && record.missionId !== undefined;
  }

  private liveLease(record: WorktreeRecord): RepositoryLease | undefined {
    const scope = MissionScopeSchema.safeParse(record.missionScope);
    if (!scope.success || record.missionId === undefined) return undefined;
    if (this.trackerIdentity !== undefined) {
      const lease = this.leases.read(this.repositoryRoot, { kind: "scope", trackerIdentity: this.trackerIdentity, scope: scope.data, id: record.missionId });
      return lease !== undefined && this.leases.isLive(lease) ? lease : undefined;
    }
    return this.leases.listScopes(this.repositoryRoot).find((lease) => lease.scope === scope.data && lease.id === record.missionId && this.leases.isLive(lease));
  }

  private isInside(worktree: string, directory: string): boolean {
    const real = (path: string): string => (existsSync(path) ? realpathSync(path) : resolve(path));
    const offset = relative(real(worktree), real(directory));
    return offset === "" || (!offset.startsWith("..") && !isAbsolute(offset));
  }
}
