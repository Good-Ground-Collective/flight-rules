import { z } from 'zod'
import { MissionIdSchema, MissionScopeSchema } from '../../hooks/mission-marker/mission-marker.schema.js'
import { MissionGoAheadSchema, MissionSettledItemSchema, missionSettledLimit } from '../mission-status/mission-status.schema.js'

/** One started mission's state in one checkout: the go-ahead it was given and the items it settled. */
export const MissionRunSchema = z.object({
  v: z.literal(1),
  repositoryRoot: z.string().min(1),
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  goAhead: MissionGoAheadSchema,
  settled: z.array(MissionSettledItemSchema).max(missionSettledLimit),
})
export type MissionRun = z.infer<typeof MissionRunSchema>

/** What identifies a run: the checkout it started in and its scope. */
export interface MissionRunKey {
  repositoryRoot: string
  scope: MissionRun['scope']
  id: string
}
