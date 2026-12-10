import type { LeaseHolder } from "../repository-lease/repository-lease.schema.js";
import type { PruneResult, SweepFilter, SweepResult } from "./worktree-sweep.schema.js";
/**
 * Takes away the worktrees flight-rules created once their work is over,
 * without losing any: uncommitted files are parked on a local branch first,
 * and a branch with unpushed commits stays in the repository.
 */
export interface WorktreeSweeper {
    /** Sweeps every registered worktree matching `filter`; `caller` may sweep worktrees of a mission whose lease it holds itself. */
    sweep(filter: SweepFilter, caller: LeaseHolder): Promise<SweepResult>;
    /** Forgets entries whose directory is gone, then sweeps the worktrees of missions with no live lease. */
    prune(caller: LeaseHolder): Promise<PruneResult>;
}
