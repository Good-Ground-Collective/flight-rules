import { z } from "zod";
import { RepositorySlugSchema } from "../../git/clone-locator/repository-slug.schema.js";
import { SubagentHarnessSchema } from "../subagent-status/subagent-status.js";

export const MissionScopeSchema = z.enum(["epic", "initiative"]);
export type MissionScope = z.infer<typeof MissionScopeSchema>;

export const MissionIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);

/** A repository a mission has touched: its `owner/repo` from the origin remote and the main checkout it lives in. */
export const MissionRepositorySchema = z.object({
  repository: RepositorySlugSchema,
  mainCheckout: z.string().min(1),
});
export type MissionRepository = z.infer<typeof MissionRepositorySchema>;

export const MissionMarkerSchema = z.looseObject({
  v: z.literal(1),
  harness: SubagentHarnessSchema,
  sessionId: z.string().min(1),
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  repositoryRoot: z.string().min(1).optional().describe('The main checkout the mission was started in; absent when it was started outside a repository.'),
  launchDir: z.string().min(1).optional().describe('The directory the mission was started from; config and tracker are resolved from here.'),
  trackerIdentity: z.string().min(1).optional().describe('The tracker the mission reads, `github:owner/repo` or `jira:<host>`; absent when it could not be resolved at start.'),
  repositories: z.array(MissionRepositorySchema).optional().describe('Every repository the mission has created a worktree in, recorded by `worktree add --mission`; the guard and the sweep cover each.'),
  startedAt: z.string(),
  consecutiveBlocks: z.number().int().nonnegative(),
  lastFingerprint: z.string().nullable(),
});
export type MissionMarker = z.infer<typeof MissionMarkerSchema>;

export const MissionMarkerPatchSchema = MissionMarkerSchema.pick({
  consecutiveBlocks: true,
  lastFingerprint: true,
}).partial();
export type MissionMarkerPatch = z.infer<typeof MissionMarkerPatchSchema>;
