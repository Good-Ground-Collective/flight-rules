import { z } from "zod";
import { MissionIdSchema, MissionScopeSchema } from "../../hooks/mission-marker/mission-marker.schema.js";
import { WorktreeTicketSchema } from "../worktree-registry/worktree-registry.schema.js";

export const SweepFilterSchema = z.object({
  ticket: WorktreeTicketSchema.optional().describe("Sweep only this ticket's worktree"),
  mission: z.object({ scope: MissionScopeSchema, id: MissionIdSchema }).optional().describe("Sweep only worktrees created for this mission"),
});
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
