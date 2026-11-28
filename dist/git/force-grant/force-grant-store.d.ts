/**
 * The human's standing approval for agents to force-rewrite history in one
 * repository. A grant covers every worktree of the repo and lapses on its own.
 */
export interface ForceGrantStore {
    /** Starts a grant that lapses after `hours` and returns when it ends. */
    grant(hours: number): Date;
    /** Ends the grant early; returns whether one was live to end. */
    revoke(): boolean;
    /** True only while a readable, unexpired grant exists. */
    isLive(): boolean;
}
