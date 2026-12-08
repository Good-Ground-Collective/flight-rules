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
}

const evaluator = new MergePolicyEvaluator()
const codes = (p: typeof policy, s: PullRequestStatus) => {
  const d = evaluator.evaluate(p, s)
  return d.status === 'blocked' ? d.reasons.map((r) => r.code) : []
}

const cases: Array<[string, typeof policy, Partial<PullRequestStatus>, string, 'human' | 'agent']> = [
  ['policy-never', MergePolicySchema.parse({ v: 1 }), {}, 'policy-never', 'human'],
  ['not-open', policy, { state: 'merged' }, 'not-open', 'agent'],
  ['draft', policy, { isDraft: true }, 'draft', 'agent'],
  ['hold-label', policy, { labels: ['Do-Not-Merge'] }, 'hold-label', 'human'],
  ['no-reviewer-verdict', policy, { reviewerVerdict: null }, 'no-reviewer-verdict', 'agent'],
  ['verdict-not-approved changes', policy, { reviewerVerdict: { sha, outcome: 'CHANGES_NEEDED' } }, 'verdict-not-approved', 'agent'],
  ['verdict-not-approved escalate', policy, { reviewerVerdict: { sha, outcome: 'ESCALATE' } }, 'verdict-not-approved', 'human'],
  ['verdict-stale', policy, { reviewerVerdict: { sha: 'b'.repeat(40), outcome: 'APPROVED' } }, 'verdict-stale', 'agent'],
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
