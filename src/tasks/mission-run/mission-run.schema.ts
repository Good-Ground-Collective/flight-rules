import { z } from 'zod'
import { MissionIdSchema, MissionRepositorySchema, MissionScopeSchema } from '../../hooks/mission-marker/mission-marker.schema.js'
import { missionGoAheadSchema, missionHeldSchema, missionSettledItemSchema, missionSettledLimit } from '@good-ground-collective/agentic-communication-standards'

const runFields = {
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  goAhead: missionGoAheadSchema,
  settled: z.array(missionSettledItemSchema).max(missionSettledLimit),
}

/** One started mission's state: the go-ahead it was given and the items it settled, keyed by the tracker work it carries. */
export const MissionRunSchema = z.object({
  v: z.literal(2),
  trackerIdentity: z.string().min(1).describe('The tracker the mission reads, `github:owner/repo` or `jira:<host>`, lowercased.'),
  repositories: z.array(MissionRepositorySchema).optional().describe('Every repository the mission has created a worktree in; `mission stop` sweeps each.'),
  ...runFields,
  held: missionHeldSchema.nullable().optional().describe('Set while a person has paused the mission; absent or null otherwise.'),
})
export type MissionRun = z.infer<typeof MissionRunSchema>

/** A run stored before missions were keyed by tracker: it belongs to the checkout it started in. */
export const LegacyMissionRunSchema = z.object({
  v: z.literal(1),
  repositoryRoot: z.string().min(1),
  ...runFields,
})
export type LegacyMissionRun = z.infer<typeof LegacyMissionRunSchema>

/** What identifies a run: the tracker, the scope and the id. */
export interface MissionRunKey {
  trackerIdentity: string
  scope: MissionRun['scope']
  id: string
}
