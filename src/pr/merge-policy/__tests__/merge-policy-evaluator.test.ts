import { describe, expect, it } from 'vitest'
import { MergePolicyEvaluator } from '../merge-policy-evaluator.js'
import { MergeBlockerCodeSchema, MergePolicySchema } from '../merge-policy.schema.js'
import type { PullRequestStatus } from '../../pull-request-host/pull-request-signals.schema.js'

const sha = 'a'.repeat(40)
const policy = MergePolicySchema.parse({ v: 1, mode: 'when-ready', reviewer: 'example-review-bot[bot]' })
const gatekeeperPolicy = MergePolicySchema.parse({ v: 1, mode: 'when-ready', reviewer: 'gatekeeper[bot]' })

const clean: PullRequestStatus = {
  number: 1,
  url: 'https://example.test/pr/1',
  title: 't',
  state: 'open',
  isDraft: false,
  headSha: sha,
  headRefName: 'feat/x',
  baseRefName: 'main',
  labels: [],
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN',
  checks: [{ name: 'build', status: 'completed', conclusion: 'success' }],
  checksTruncated: false,
  unresolvedThreads: 0,
  outdatedThreads: 0,
  reviewerVerdict: { sha, outcome: 'APPROVED' },
  reviewerUsageLimit: null,
}

const evaluator = new MergePolicyEvaluator()
const codes = (p: typeof policy, s: PullRequestStatus) => {
  const d = evaluator.evaluate(p, s)
  return d.status === 'blocked' ? d.reasons.map((r) => r.code) : []
}

const limited = (resetsAt: string | null = '2026-11-30T07:00:00.000Z', resetText: string | null = null): Partial<PullRequestStatus> => ({
  reviewerVerdict: { sha, outcome: 'INCOMPLETE' },
  reviewerUsageLimit: { resetsAt, resetText },
})
const failedReview = { name: 'review', status: 'completed', conclusion: 'failure' }

const cases: Array<[string, typeof policy, Partial<PullRequestStatus>, string, 'human' | 'agent']> = [
  ['policy-never', MergePolicySchema.parse({ v: 1 }), {}, 'policy-never', 'human'],
  ['not-open', policy, { state: 'merged' }, 'not-open', 'agent'],
  ['draft', policy, { isDraft: true }, 'draft', 'agent'],
  ['hold-label', policy, { labels: ['Do-Not-Merge'] }, 'hold-label', 'human'],
  ['no-reviewer-verdict', policy, { reviewerVerdict: null }, 'no-reviewer-verdict', 'agent'],
  ['verdict-not-approved changes', policy, { reviewerVerdict: { sha, outcome: 'CHANGES_NEEDED' } }, 'verdict-not-approved', 'agent'],
  ['verdict-not-approved escalate', policy, { reviewerVerdict: { sha, outcome: 'ESCALATE' } }, 'verdict-not-approved', 'human'],
  ['verdict-stale', policy, { reviewerVerdict: { sha: 'b'.repeat(40), outcome: 'APPROVED' } }, 'verdict-stale', 'agent'],
  ['reviewer-usage-limit', policy, { ...limited(), checks: [failedReview] }, 'reviewer-usage-limit', 'agent'],
  ['checks-pending', policy, { checks: [{ name: 'build', status: 'pending', conclusion: null }] }, 'checks-pending', 'agent'],
  ['checks-failed', policy, { checks: [{ name: 'build', status: 'completed', conclusion: 'failure' }] }, 'checks-failed', 'agent'],
  ['skipped review check', policy, { checks: [{ name: 'review', status: 'completed', conclusion: 'skipped' }] }, 'checks-failed', 'agent'],
  ['skipped check named for the reviewer login', gatekeeperPolicy, { checks: [{ name: 'Gatekeeper / verdict', status: 'completed', conclusion: 'skipped' }] }, 'checks-failed', 'agent'],
  ['checks-truncated', policy, { checksTruncated: true }, 'checks-truncated', 'agent'],
  ['unresolved-threads', policy, { unresolvedThreads: 2 }, 'unresolved-threads', 'agent'],
  ['outdated-threads', policy, { unresolvedThreads: 2, outdatedThreads: 2 }, 'outdated-threads', 'human'],
  ['conflicting', policy, { mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }, 'conflicting', 'agent'],
  ['dirty alone', policy, { mergeStateStatus: 'DIRTY' }, 'conflicting', 'agent'],
  ['merge-state-unknown mergeable', policy, { mergeable: 'UNKNOWN' }, 'merge-state-unknown', 'agent'],
  ['merge-state-unknown status', policy, { mergeStateStatus: 'UNKNOWN' }, 'merge-state-unknown', 'agent'],
  ['merge-state-blocked', policy, { mergeStateStatus: 'BLOCKED' }, 'merge-state-blocked', 'human'],
  ['merge-state-blocked with a hold label', policy, { mergeStateStatus: 'BLOCKED', labels: ['hold'] }, 'merge-state-blocked', 'human'],
  ['merge-state-blocked while checks run', policy, { mergeStateStatus: 'BLOCKED', checks: [{ name: 'build', status: 'pending', conclusion: null }] }, 'merge-state-blocked', 'agent'],
  ['merge-state-blocked by a stale verdict', policy, { mergeStateStatus: 'BLOCKED', reviewerVerdict: { sha: 'b'.repeat(40), outcome: 'APPROVED' } }, 'merge-state-blocked', 'agent'],
  ['merge-state-blocked by open threads', policy, { mergeStateStatus: 'BLOCKED', unresolvedThreads: 1 }, 'merge-state-blocked', 'agent'],
  ['behind', policy, { mergeStateStatus: 'BEHIND' }, 'behind', 'agent'],
  ['unstable', policy, { mergeStateStatus: 'UNSTABLE' }, 'checks-failed', 'agent'],
]

describe('MergePolicyEvaluator', () => {
  it('is ready when every rule holds', () => {
    expect(evaluator.evaluate(policy, clean)).toEqual({ status: 'ready', headSha: sha, method: 'squash', deleteBranch: true })
  })

  it('accepts HAS_HOOKS, and skipped or neutral non-review checks', () => {
    const signals = {
      ...clean,
      mergeStateStatus: 'HAS_HOOKS' as const,
      checks: [
        { name: 'optional', status: 'completed', conclusion: 'skipped' },
        { name: 'lint', status: 'completed', conclusion: 'neutral' },
      ],
    }
    expect(evaluator.evaluate(policy, signals).status).toBe('ready')
  })

  it.each(cases)('%s', (_name, p, patch, code, clearedBy) => {
    const decision = evaluator.evaluate(p, { ...clean, ...patch })
    expect(decision.status).toBe('blocked')
    if (decision.status !== 'blocked') return
    expect(decision.reasons.find((r) => r.code === code)?.clearedBy).toBe(clearedBy)
  })

  it('covers every blocker code', () => {
    const seen = new Set(cases.map(([, , , code]) => code))
    expect([...seen].sort()).toEqual([...MergeBlockerCodeSchema.options].sort())
  })

  it('splits outdated threads from the ones remediation can work', () => {
    const decision = evaluator.evaluate(policy, { ...clean, unresolvedThreads: 3, outdatedThreads: 1 })
    expect(decision.status === 'blocked' ? decision.reasons : []).toEqual([
      { code: 'unresolved-threads', detail: '2 unresolved review thread(s)', clearedBy: 'agent' },
      expect.objectContaining({ code: 'outdated-threads', clearedBy: 'human' }),
    ])
  })

  describe('reviewer usage limit', () => {
    const details = (status: Partial<PullRequestStatus>) => {
      const decision = evaluator.evaluate(policy, { ...clean, ...status })
      return decision.status === 'blocked' ? decision.reasons : []
    }

    it('replaces verdict-not-approved and the reviewer check failure, and names the reset time', () => {
      const reasons = details({ ...limited(), checks: [failedReview], mergeStateStatus: 'UNSTABLE' })
      expect(reasons).toEqual([
        { code: 'reviewer-usage-limit', detail: 'the reviewer hit its usage limit; resets 2026-11-30T07:00:00.000Z', clearedBy: 'agent' },
      ])
    })

    it('reports free text and unknown reset times', () => {
      expect(details({ ...limited(null, '7am (UTC)') })[0]?.detail).toContain('resets 7am (UTC)')
      expect(details({ ...limited(null, null) })[0]?.detail).toContain('reset time unknown')
    })

    it('still reports other failing checks', () => {
      const build = { name: 'build', status: 'completed', conclusion: 'failure' }
      expect(codes(policy, { ...clean, ...limited(), checks: [failedReview, build] })).toEqual(['reviewer-usage-limit', 'checks-failed'])
    })

    it('excuses a failing review check but not a failing preview check', () => {
      const preview = { name: 'preview', status: 'completed', conclusion: 'failure' }
      expect(codes(policy, { ...clean, ...limited(), checks: [preview] })).toEqual(['reviewer-usage-limit', 'checks-failed'])
      expect(codes(policy, { ...clean, ...limited(), checks: [failedReview] })).toEqual(['reviewer-usage-limit'])
    })

    it('still does not pass a skipped Preview check', () => {
      expect(codes(policy, { ...clean, checks: [{ name: 'Preview', status: 'completed', conclusion: 'skipped' }] })).toEqual(['checks-failed'])
    })

    it('does not apply when the verdict is for an older head', () => {
      const stale = { reviewerVerdict: { sha: 'b'.repeat(40), outcome: 'INCOMPLETE' as const }, reviewerUsageLimit: limited().reviewerUsageLimit ?? null }
      expect(codes(policy, { ...clean, ...stale, checks: [failedReview] })).toEqual(['verdict-stale', 'verdict-not-approved', 'checks-failed'])
    })

    it('leaves an INCOMPLETE verdict without a usage limit as it was', () => {
      expect(codes(policy, { ...clean, reviewerVerdict: { sha, outcome: 'INCOMPLETE' }, checks: [failedReview] })).toEqual([
        'verdict-not-approved',
        'checks-failed',
      ])
    })
  })

  it('lists every failed rule', () => {
    expect(codes(policy, { ...clean, isDraft: true, unresolvedThreads: 1, reviewerVerdict: null })).toEqual([
      'draft',
      'no-reviewer-verdict',
      'unresolved-threads',
    ])
  })
})

describe('MergePolicySchema', () => {
  it('applies defaults', () => {
    expect(MergePolicySchema.parse({ v: 1 })).toEqual({
      v: 1,
      mode: 'never',
      holdLabels: ['hold', 'do-not-merge'],
      method: 'squash',
      deleteBranch: true,
    })
  })

  it('requires a reviewer for when-ready and rejects unknown keys', () => {
    expect(MergePolicySchema.safeParse({ v: 1, mode: 'when-ready' }).success).toBe(false)
    expect(MergePolicySchema.safeParse({ v: 1, extra: true }).success).toBe(false)
    expect(MergePolicySchema.safeParse({ v: 2 }).success).toBe(false)
  })
})
