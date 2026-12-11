import { z } from "zod";
import { SubagentHarnessSchema } from "../subagent-status/subagent-status.js";

export const MissionScopeSchema = z.enum(["epic", "initiative"]);
export type MissionScope = z.infer<typeof MissionScopeSchema>;

export const MissionIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);

export const MissionMarkerSchema = z.looseObject({
  v: z.literal(1),
  harness: SubagentHarnessSchema,
  sessionId: z.string().min(1),
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  repositoryRoot: z.string().min(1).optional().describe('The main checkout the mission was started in; absent when it was started outside a repository.'),
  launchDir: z.string().min(1).optional().describe('The directory the mission was started from; config and tracker are resolved from here.'),
  trackerIdentity: z.string().min(1).optional().describe('The tracker the mission reads, `github:owner/repo` or `jira:<host>`; absent when it could not be resolved at start.'),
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
