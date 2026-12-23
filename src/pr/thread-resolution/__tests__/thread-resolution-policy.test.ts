import { describe, expect, it } from 'vitest'
import type { FindingRecord } from '../../../code-review/review.schema.js'
import type { ReviewThread, ReviewThreadComment } from '../../pull-request-host/pull-request-host.js'
import { ThreadResolutionPolicy } from '../thread-resolution-policy.js'

const comment = (authorLogin: string, authorType: 'User' | 'Bot' = 'Bot'): ReviewThreadComment => ({
  id: 'C', url: 'https://github.com/o/r/pull/1#discussion_r1', authorLogin, authorType, body: 'x', createdAt: '2026-12-22T00:00:00Z', viewerDidAuthor: authorLogin === 'coder',
})
const record = (type: 'fix' | 'clarify' | 'decide', blocking: boolean): FindingRecord =>
  ({ status: 'open', evidence: [], finding: { type, blocking } }) as unknown as FindingRecord
const thread = (patch: Partial<ReviewThread> = {}): ReviewThread => ({
  id: 'T', path: 'a.ts', line: 1, originalLine: 1, isResolved: false, isOutdated: false, commentsTruncated: false,
  comments: [comment('reviewer'), comment('coder')], finding: record('fix', false), markerError: null, ...patch,
})
const policy = new ThreadResolutionPolicy()

describe('ThreadResolutionPolicy', () => {
  it.each<[string, Partial<ReviewThread>]>([
    ['an answered non-blocking fix', {}],
    ['an answered non-blocking clarify', { finding: record('clarify', false) }],
    ['an answered outdated thread', { isOutdated: true }],
  ])('allows %s', (_name, patch) => {
    expect(policy.refusal(thread(patch))).toBeNull()
  })

  it.each<[string, Partial<ReviewThread>, string]>([
    ['a non-blocking decide', { finding: record('decide', false) }, 'a person answers'],
    ['a blocking decide', { finding: record('decide', true) }, 'a person answers'],
    ['a blocking fix', { finding: record('fix', true) }, 'it is blocking'],
    ['an unanswered thread', { comments: [comment('reviewer')] }, 'last comment'],
    ['a thread the reviewer pushed back on', { comments: [comment('reviewer'), comment('coder'), comment('reviewer')] }, 'last comment'],
    ['a thread a person pushed back on', { comments: [comment('reviewer'), comment('coder'), comment('owner', 'User')] }, 'last comment'],
    ['a thread another bot answered', { comments: [comment('reviewer'), comment('other-bot')] }, 'last comment'],
    ['a thread with no trusted finding', { finding: null }, 'no finding'],
    ['a malformed marker', { finding: null, markerError: 'invalid JSON' }, 'malformed'],
    ['a truncated thread', { commentsTruncated: true }, 'more comments'],
  ])('refuses %s', (_name, patch, reason) => {
    expect(policy.refusal(thread(patch))).toContain(reason)
  })
})
