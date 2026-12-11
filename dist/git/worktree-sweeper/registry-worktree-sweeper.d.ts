import { z } from "zod";
import { type CommitMessageBuilder } from "../commit-message-builder/commit-message-builder.js";
import { RepositoryLeaseStore } from "../repository-lease/repository-lease-store.js";
import type { LeaseHolder } from "../repository-lease/repository-lease.schema.js";
import type { WorktreeRegistry } from "../worktree-registry/worktree-registry.js";
import { SessionPresenceStore } from "../../hooks/session-presence/session-presence-store.js";
import { type PruneResult, type SweepFilter, type SweepResult } from "./worktree-sweep.schema.js";
import type { WorktreeSweeper } from "./worktree-sweeper.js";
declare const RegistryWorktreeSweeperPropsSchema: z.ZodObject<{
    repositoryRoot: z.ZodString;
    registry: z.ZodCustom<WorktreeRegistry, WorktreeRegistry>;
    leases: z.ZodDefault<z.ZodInstanceOf<RepositoryLeaseStore>>;
    trackerIdentity: z.ZodOptional<z.ZodString>;
    commitMessages: z.ZodDefault<z.ZodCustom<CommitMessageBuilder, CommitMessageBuilder>>;
    occupiedDirectories: z.ZodDefault<z.ZodArray<z.ZodString>>;
    sessions: z.ZodDefault<z.ZodInstanceOf<SessionPresenceStore>>;
}, z.core.$strip>;
export type RegistryWorktreeSweeperProps = z.input<typeof RegistryWorktreeSweeperPropsSchema>;
/**
 * Sweeps the worktrees recorded in a `WorktreeRegistry`. Dirty work, untracked
 * files included, is committed to a local `chore/<ticket>-park-<timestamp>`
 * branch through `NodeGitExecutor`, never pushed. A failed park returns the
 * worktree to its original branch and deletes the empty park branch. Removal
 * never forces, so git itself is the last guard against losing anything; a worktree that cannot be
 * removed is reported as skipped and left registered.
 */
export declare class RegistryWorktreeSweeper implements WorktreeSweeper {
    private readonly repositoryRoot;
    private readonly registry;
    private readonly leases;
    private readonly trackerIdentity;
    private readonly commitMessages;
    private readonly occupiedDirectories;
    private readonly sessions;
    private readonly main;
    constructor(props: RegistryWorktreeSweeperProps);
    sweep(filter: SweepFilter, caller: LeaseHolder): Promise<SweepResult>;
    prune(caller: LeaseHolder): Promise<PruneResult>;
    private sweepRecords;
    private sweepOne;
    private parkChanges;
    private startParkBranch;
    private stamp;
    private blockerFor;
    private hasMission;
    private liveLease;
    private isInside;
}
export {};
