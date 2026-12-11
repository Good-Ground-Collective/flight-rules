import { z } from 'zod'
import { MergeBlockerCodeSchema, MergePolicySchema } from '../../pr/merge-policy/merge-policy.schema.js'
import { TrackerDependencyPlanSchema } from '../../operations/tracker-dependency-plan.schema.js'

export const missionActions = ['start', 'merge', 'remediate', 'close', 'wait', 'human', 'none'] as const
export const missionAgentActions = ['start', 'merge', 'remediate', 'close'] as const
export const missionBuckets = ['startable', 'inFlight', 'mergeable', 'awaitingHuman', 'blocked', 'done'] as const

/** Most items one bucket carries; the classifier drops the rest and warns. */
export const missionBucketLimit = 200
/** Most reasons one item carries. */
export const missionReasonLimit = 8
/** Longest reason detail, in characters. */
export const missionDetailLimit = 200
/** Most warnings a status carries. */
export const missionWarningLimit = 50
/** Longest warning, in characters. */
export const missionWarningLength = 500
/** Most dependency cycles a status lists. */
export const missionCycleLimit = 50
/** Tickets in flight at once, building and in review together, when config sets no `maxTicketsInFlight`. */
export const missionMaxTicketsInFlightDefault = 3
/** Most repositories a status summarizes. */
export const missionRepositoryLimit = 100
/** Highest wave an item reports. */
export const missionWaveLimit = 1000

export const MissionActionSchema = z.enum(missionActions)

export const MissionReasonCodeSchema = z.enum([
  ...MergeBlockerCodeSchema.options,
  'policy-ready',
  'ready-to-start',
  'ticket-done',
  'no-open-pr',
  'in-review-without-pr',
  'external-blocker',
  'epic-not-in-flight',
  'waiting-on-blocker',
  'merged-pending-close',
  'wip-limit',
  'repository-unset',
  'repository-no-clone',
  'repository-ambiguous-clone',
])

const TicketIdSchema = z.string().min(1).max(64)

/** Most review logins a go-ahead trusts. */
export const missionTrustedLoginLimit = 50
/** Most tickets a go-ahead's subset names. */
export const missionSubsetLimit = 200
/** Most settled items a run keeps. */
export const missionSettledLimit = 200
/** Longest settle reason, in characters. */
export const missionSettleReasonLength = 500

export const MissionGoAheadSchema = z.object({
  givenAt: z.string().min(1).max(64).describe('When `mission start` recorded the go-ahead, as an ISO 8601 UTC time.'),
  trustedLogins: z.array(z.string().min(1).max(100)).max(missionTrustedLoginLimit).describe('Review logins whose threads remediation may fix.'),
  baseBranch: z.string().min(1).max(256).nullable().describe('The branch every repository branches from unless `bases` names its own; null when none was given.'),
  bases: z
    .record(z.string().min(1).max(256), z.string().min(1).max(256))
    .default({})
    .describe('The branch to start from in each repository, keyed by `owner/repo`; a repository not listed uses `baseBranch`, or its default branch when that is null.'),
  subset: z
    .array(TicketIdSchema)
    .min(1)
    .max(missionSubsetLimit)
    .nullable()
    .describe('The tickets the go-ahead covers; null means the whole scope.'),
})

export const MissionSettledItemSchema = z.object({
  ticket: TicketIdSchema,
  action: MissionActionSchema.describe('The action the item reported when it was settled.'),
  headSha: z.string().min(1).max(64).nullable().describe('The pull request head when it was settled; null without a pull request.'),
  reason: z.string().min(1).max(missionSettleReasonLength),
  settledAt: z.string().min(1).max(64),
})

export const MissionItemSchema = z.object({
  ticket: z.object({
    id: TicketIdSchema,
    title: z.string().min(1).max(500),
    status: z.enum(['todo', 'in-progress', 'in-review', 'done']).describe('Normalized across trackers.'),
    epicId: TicketIdSchema,
    repository: z.string().nullable().describe('Repository (owner/repo) the ticket belongs in; null when unset or malformed.'),
  }),
  wave: z
    .number()
    .int()
    .min(0)
    .max(missionWaveLimit)
    .describe('Never negative: a done ticket is wave 0; a ticket in or behind a dependency cycle is one past the last planned wave.'),
  repository: z
    .string()
    .nullable()
    .describe('The repository the ticket was resolved to: its own `repository`, else config `repo` when no ticket in the mission names a different one. Null when unresolved.'),
  clonePath: z.string().nullable().describe('The local clone that repository is read from; null when there is none or more than one.'),
  action: MissionActionSchema,
  pr: z
    .object({
      number: z.number().int().min(1).max(2147483647),
      url: z.string().min(1).max(512),
      state: z.enum(['open', 'merged', 'closed']),
      isDraft: z.boolean(),
      headSha: z.string().min(1).max(64),
      baseRefName: z.string().min(1).max(256),
    })
    .nullable()
    .describe('Null when no pull request matches the ticket. With several matches, an open one beats a merged one, then the highest number wins.'),
  reasons: z
    .array(z.object({ code: MissionReasonCodeSchema, detail: z.string().max(missionDetailLimit) }))
    .min(1)
    .max(missionReasonLimit),
  excludedBy: z
    .enum(['settled', 'subset'])
    .nullable()
    .describe('Why `next` leaves the item out: a holding settled entry, or a ticket outside the go-ahead subset. Null when it counts.'),
})

export const MissionRepositorySchema = z.object({
  repository: z.string().min(1).max(200),
  clonePath: z.string().nullable().describe('The clone read from; null when the repository has none or several.'),
  signals: z
    .enum(['available', 'unconfigured', 'failed', 'unread'])
    .describe('`unread` when no pull request read was attempted because the repository has no single clone.'),
  policyMode: MergePolicySchema.shape.mode.nullable().describe('Merge policy mode read from the clone; null when unread.'),
  warning: z.string().max(missionWarningLength).nullable().describe('Why the pull request or policy read degraded; null when it did not.'),
})

const bucket = z.array(MissionItemSchema).max(missionBucketLimit)
export const MissionCrossEpicEdgeSchema = TrackerDependencyPlanSchema.shape.crossEpicEdges.element.extend({
  ticket: TicketIdSchema,
  ticketEpic: TicketIdSchema,
  blockedBy: TicketIdSchema,
  blockerEpic: TicketIdSchema.nullable(),
  justification: z.string().max(1000).nullable(),
})

export const MissionRunViewSchema = z.object({
  goAhead: MissionGoAheadSchema,
  settled: z
    .array(
      MissionSettledItemSchema.extend({
        holds: z.boolean().describe('True while the ticket still reports the same action and pull request head; only a holding item is left out of `next`.'),
      }),
    )
    .max(missionSettledLimit),
})

export const MissionStatusSchema = z.object({
  v: z.literal(1),
  scope: z.object({ kind: z.enum(['epic', 'initiative']), id: TicketIdSchema, title: z.string().min(1).max(500) }),
  epicInFlight: TicketIdSchema.nullable().describe('Null when no epic has open tickets.'),
  complete: z.boolean().describe('True only when every ticket is done.'),
  next: z
    .array(z.enum(missionAgentActions))
    .describe('The sorted set of `start`, `merge`, `remediate` and `close` present, leaving out settled items and tickets outside the subset.'),
  counts: z.object({
    startable: z.number().int().min(0),
    inFlight: z.number().int().min(0),
    mergeable: z.number().int().min(0),
    awaitingHuman: z.number().int().min(0),
    blocked: z.number().int().min(0),
    done: z.number().int().min(0),
  }),
  startable: bucket,
  inFlight: bucket,
  mergeable: bucket,
  awaitingHuman: bucket,
  blocked: bucket,
  done: bucket,
  cycles: z
    .array(z.array(TicketIdSchema).max(missionBucketLimit))
    .max(missionCycleLimit)
    .describe('One sorted id list per strongly connected component of the blocked-by graph among open tickets, ordered by first id.'),
  crossEpicEdges: z.array(MissionCrossEpicEdgeSchema).max(missionBucketLimit),
  repositories: z
    .array(MissionRepositorySchema)
    .max(missionRepositoryLimit)
    .describe('One entry per repository the open tickets resolved to, sorted by name, with where its pull requests and merge policy were read from.'),
  warnings: z.array(z.string().max(missionWarningLength)).max(missionWarningLimit),
  run: MissionRunViewSchema.nullable().describe('The stored go-ahead and settled items of a started mission in this checkout; null when none is stored.'),
})

export type MissionAction = z.infer<typeof MissionActionSchema>
export type MissionReasonCode = z.infer<typeof MissionReasonCodeSchema>
export type MissionItem = z.infer<typeof MissionItemSchema>
export type MissionStatus = z.infer<typeof MissionStatusSchema>
export type MissionGoAhead = z.infer<typeof MissionGoAheadSchema>
export type MissionSettledItem = z.infer<typeof MissionSettledItemSchema>
export type MissionRepository = z.infer<typeof MissionRepositorySchema>
export type MissionRunView = z.infer<typeof MissionRunViewSchema>
