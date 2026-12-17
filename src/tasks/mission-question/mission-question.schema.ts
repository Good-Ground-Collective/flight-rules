import { missionIdLimit } from '@good-ground-collective/agentic-communication-standards'
import { z } from 'zod'
import type { MissionRunKey } from '../mission-run/mission-run.schema.js'
import { MissionIdSchema, MissionScopeSchema } from '../../hooks/mission-marker/mission-marker.schema.js'

export const missionQuestionLimit = 200
export const missionQuestionAsksLength = 500

/** A question put to a person while a mission runs and not yet answered or dropped. */
export const MissionQuestionSchema = z.object({
  questionId: z.string().min(1).max(200).regex(/^\S+$/).describe('The id `ask_human` or `flight-rules ask` gave the question.'),
  route: z.enum(['tools', 'commands']).describe('How the question was asked, named as docs/human-interaction.md names the routes.'),
  ticket: z.string().min(1).max(missionIdLimit).regex(/^\S+$/).nullable().describe('The ticket the question is about; null when it is about the whole mission.'),
  asks: z.string().min(1).max(missionQuestionAsksLength).describe('What was asked, in a sentence or two.'),
  sessionId: z.string().min(1).nullable().describe('The host session that asked; the commands route finds an answer only from that session.'),
  askedAt: z.iso.datetime().describe('When the question was asked, in UTC.'),
})
export type MissionQuestion = z.infer<typeof MissionQuestionSchema>

/** One mission's open questions, keyed like its run: the tracker, the scope and the id. */
export const MissionQuestionFileSchema = z.object({
  v: z.literal(1),
  trackerIdentity: z.string().min(1).describe('The tracker the mission reads, `github:owner/repo` or `jira:<host>`, lowercased.'),
  scope: MissionScopeSchema,
  id: MissionIdSchema,
  questions: z.array(MissionQuestionSchema).max(missionQuestionLimit),
})
export type MissionQuestionFile = z.infer<typeof MissionQuestionFileSchema>

/** What identifies a mission's questions: the tracker, the scope and the id, as for its run. */
export type MissionQuestionKey = MissionRunKey
