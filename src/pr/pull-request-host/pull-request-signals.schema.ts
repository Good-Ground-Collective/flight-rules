import { z } from 'zod'
import { ReviewOutcomeSchema } from '../../code-review/review.schema.js'

export const PullRequestCheckSchema = z.object({
  name: z.string(),
  status: z.string().describe('Lowercase run status; `completed` once the check has finished, a status context that is still pending reads `pending`.'),
  conclusion: z.string().nullable().describe('Lowercase conclusion such as `success`, `failure` or `skipped`; null until the check completes.'),
})

export const ReviewerUsageLimitSchema = z.object({
  resetsAt: z.string().nullable().describe('ISO time the bot gave as `YYYY-MM-DD HH:MM UTC`; null for any other form.'),
  resetText: z.string().nullable().describe('The bot\'s free-text reset time, such as `7am (UTC)`, kept as written; null when it gave a date or none.'),
})

export const PullRequestSignalsSchema = z.object({
  ticket: z.string().describe('Ticket id the pull request was matched to by head branch or title scope.'),
  number: z.number(),
  url: z.string(),
  title: z.string(),
  state: z.enum(['open', 'merged', 'closed']),
  isDraft: z.boolean(),
  headSha: z.string(),
  headRefName: z.string(),
  baseRefName: z.string(),
  labels: z.array(z.string()),
  mergeable: z.enum(['MERGEABLE', 'CONFLICTING', 'UNKNOWN']),
  mergeStateStatus: z.enum(['BEHIND', 'BLOCKED', 'CLEAN', 'DIRTY', 'DRAFT', 'HAS_HOOKS', 'UNKNOWN', 'UNSTABLE']),
  checks: z.array(PullRequestCheckSchema).describe('Check runs and status contexts on the head commit.'),
  checksTruncated: z.boolean().describe('True when the head commit has more checks than were read, so a passing list proves nothing.'),
  unresolvedThreads: z.number().int().nonnegative().describe('Every unresolved review thread, outdated ones included.'),
  outdatedThreads: z
    .number()
    .int()
    .nonnegative()
    .describe('The unresolved review threads that are outdated, counted in `unresolvedThreads` too; remediation skips them, so a person resolves them.'),
  reviewerVerdict: z
    .object({ sha: z.string(), outcome: ReviewOutcomeSchema })
    .nullable()
    .describe('Newest state marker from the configured reviewer; null when there is none or it is malformed.'),
  reviewerUsageLimit: ReviewerUsageLimitSchema.nullable().describe(
    'Set when the newest reviewer state comment is an INCOMPLETE verdict that reports the Claude usage limit.',
  ),
})

export type ReviewerUsageLimit = z.infer<typeof ReviewerUsageLimitSchema>
export type PullRequestCheck = z.infer<typeof PullRequestCheckSchema>
export type PullRequestSignals = z.infer<typeof PullRequestSignalsSchema>

/** Signals for a pull request read by number, where no ticket was matched. */
export type PullRequestStatus = Omit<PullRequestSignals, 'ticket'>

export interface PullRequestSignalsOptions {
  /**
   * Login whose state marker counts as the review verdict; an entry ending in `[bot]` trusts only the Bot with that login.
   * Unset when the merge policy names no reviewer, so the verdict is always null.
   */
  reviewer?: string | undefined
}
