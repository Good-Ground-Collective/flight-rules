import { z } from "zod";
export declare const SweepFilterSchema: z.ZodObject<{
    ticket: z.ZodOptional<z.ZodString>;
    mission: z.ZodOptional<z.ZodObject<{
        scope: z.ZodEnum<{
            epic: "epic";
            initiative: "initiative";
        }>;
        id: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type SweepFilter = z.input<typeof SweepFilterSchema>;
export interface RemovedWorktree {
    ticket: string;
    path: string;
    branch: string;
}
export interface ParkedWork {
    ticket: string;
    branch: string;
    parkedFrom: string;
}
export interface KeptBranch {
    ticket: string;
    branch: string;
    unpushedCommits: number;
}
export interface SkippedWorktree {
    ticket: string;
    path: string;
    reason: string;
}
/** What a sweep did: worktrees taken away, work parked on local branches, branches left in place for their unpushed commits, and worktrees left alone with the reason. */
export interface SweepResult {
    removed: RemovedWorktree[];
    parked: ParkedWork[];
    kept: KeptBranch[];
    skipped: SkippedWorktree[];
}
export interface ForgottenWorktree {
    ticket: string;
    path: string;
}
/** What a prune did: registry entries dropped because their directory was gone, and the sweep of worktrees whose mission no longer holds a live lease. */
export interface PruneResult {
    forgotten: ForgottenWorktree[];
    sweep: SweepResult;
}
