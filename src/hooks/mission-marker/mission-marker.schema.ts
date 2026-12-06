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
  repositoryRoot: z.string().min(1),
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
