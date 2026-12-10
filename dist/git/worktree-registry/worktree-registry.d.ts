import type { WorktreeRecord } from "./worktree-registry.schema.js";
/** The worktrees flight-rules created for this repository, shared by the main checkout and every linked worktree. */
export interface WorktreeRegistry {
    list(): WorktreeRecord[];
    find(ticket: string): WorktreeRecord | undefined;
    /** Records the worktree, replacing any earlier record for the same ticket. */
    record(record: WorktreeRecord): void;
    /** Drops the ticket's record; returns whether one existed. */
    forget(ticket: string): boolean;
}
