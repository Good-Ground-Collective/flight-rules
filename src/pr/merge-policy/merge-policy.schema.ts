import { z } from 'zod'

export const MergePolicySchema = z
  .strictObject({
    v: z.literal(1),
    mode: z.enum(['never', 'when-ready']).default('never').describe('`never` blocks every merge; `when-ready` allows a merge once every readiness rule holds.'),
    reviewer: z.string().min(1).optional().describe('Login whose state marker is the review verdict; required for `when-ready`.'),
    holdLabels: z.array(z.string()).default(['hold', 'do-not-merge']).describe('Labels that block a merge, matched case-insensitively.'),
    method: z.enum(['squash', 'merge', 'rebase']).default('squash'),
    deleteBranch: z.boolean().default(true),
  })
  .refine((policy) => policy.mode !== 'when-ready' || policy.reviewer !== undefined, {
    message: '`reviewer` is required when `mode` is `when-ready`',
    path: ['reviewer'],
  })

export const MergeBlockerCodeSchema = z.enum([
  'policy-never',
  'not-open',
  'draft',
  'hold-label',
  'no-reviewer-verdict',
  'verdict-not-approved',
  'verdict-stale',
  'reviewer-usage-limit',
  'checks-pending',
  'checks-failed',
  'checks-truncated',
  'unresolved-threads',
  'outdated-threads',
  'conflicting',
  'merge-state-unknown',
  'merge-state-blocked',
  'behind',
])

export const MergeBlockerSchema = z.object({
  code: MergeBlockerCodeSchema,
  detail: z.string(),
  clearedBy: z
    .enum(['human', 'agent'])
    .describe('`human` when only a person can clear the blocker; `agent` when an agent can fix it or waiting will.'),
})

export const MergeDecisionSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    headSha: z.string(),
    method: z.enum(['squash', 'merge', 'rebase']),
    deleteBranch: z.boolean(),
  }),
  z.object({
    status: z.literal('blocked'),
    reasons: z.array(MergeBlockerSchema).min(1).describe('Every failed rule, not only the first.'),
  }),
])

export type MergePolicy = z.infer<typeof MergePolicySchema>
export type MergeBlockerCode = z.infer<typeof MergeBlockerCodeSchema>
export type MergeBlocker = z.infer<typeof MergeBlockerSchema>
export type MergeDecision = z.infer<typeof MergeDecisionSchema>
