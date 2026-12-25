import { describe, it, expect } from 'vitest'
import type { MissionRun } from '../../mission-run/mission-run.schema.js'
import { MissionClassifier, type MissionClassifierInput, type MissionPullRequest, type MissionTicket } from '../mission-classifier.js'
import { MergeDecisionKey } from '../merge-decision-key.js'
import { missionIdLimit, missionSnapshotSchema, missionTitleLimit, type MissionSnapshot } from '@good-ground-collective/agentic-communication-standards'
import { MergePolicySchema, type MergeBlocker, type MergeBlockerCode, type MergeDecision } from '../../../pr/merge-policy/merge-policy.schema.js'
import { MergePolicyEvaluator } from '../../../pr/merge-policy/merge-policy-evaluator.js'

const ticket = (id: string, status = 'open', blockedBy: string[] = [], epicId = 'E1'): MissionTicket => ({
  id,
  title: `Ticket ${id}`,
  status,
  epicId,
  repository: null,
  blockedBy,
  resolvedRepository: null,
  repositoryProblem: null,
  clonePaths: [],
  cloneReason: null,
})

const staleLabelled = (id: string, labels: string[]): MissionTicket => ({ ...ticket(id, 'closed'), statusLabels: labels })

const inRepository = (subject: MissionTicket, repository: string, clonePath = `/clones/${repository}`): MissionTicket => ({
  ...subject,
  repository,
  resolvedRepository: repository,
  clonePaths: [clonePath],
})

const keyed = (decisions: Record<number, MergeDecision>, repository: string | null = null): Record<string, MergeDecision> =>
  Object.fromEntries(Object.entries(decisions).map(([number, decision]) => [MergeDecisionKey.of(repository, Number(number)), decision]))

const pr = (ticketId: string, number: number, state: MissionPullRequest['state'] = 'open', repository: string | null = null): MissionPullRequest => ({
  repository,
  ticket: ticketId,
  number,
  url: `https://example.test/pull/${number}`,
  title: `feat(${ticketId}): x`,
  state,
  isDraft: false,
  headSha: 'a'.repeat(40),
  headRefName: `feat/${ticketId}-x`,
  baseRefName: 'main',
  labels: [],
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN',
  checks: [],
  checksTruncated: false,
  unresolvedThreads: 0,
  outdatedThreads: 0,
  reviewerVerdict: null,
  reviewerUsageLimit: null,
})

const blocker = (code: MergeBlockerCode, clearedBy: 'human' | 'agent' = 'agent', detail: string = code): MergeBlocker => ({ code, detail, clearedBy })
const blocked = (...reasons: MergeBlocker[]): MergeDecision => ({ status: 'blocked', reasons })
const ready = (): MergeDecision => ({ status: 'ready', headSha: 'a'.repeat(40), method: 'squash', deleteBranch: true })

const waves = (tickets: MissionTicket[], layout: string[][]): MissionClassifierInput['plan'] => ({
  waves: layout.map((ids) => ids.map((id) => ({ id, status: 'open', blockedBy: tickets.find((t) => t.id === id)?.blockedBy ?? [], repository: null }))),
  crossEpicEdges: [],
  warnings: [],
})

const run = (
  tickets: MissionTicket[],
  layout: string[][],
  extra: Partial<MissionClassifierInput> = {},
): MissionSnapshot =>
  new MissionClassifier().classify({
    scope: { kind: 'epic', id: 'E1', title: 'Epic' },
    epicOrder: ['E1'],
    plan: waves(tickets, layout),
    tickets,
    externalBlockerStatus: {},
    prs: [],
    decisions: {},
    ...extra,
  })

const only = (status: MissionSnapshot) => [...status.startable, ...status.inFlight, ...status.mergeable, ...status.awaitingHuman, ...status.blocked, ...status.done][0]

describe('MissionClassifier rules', () => {
  const cases: [string, MissionTicket, Partial<MissionClassifierInput>, string, string, string][] = [
    ['done status', ticket('1', 'closed'), {}, 'done', 'none', 'ticket-done'],
    ['todo in wave 0', ticket('1'), {}, 'startable', 'start', 'ready-to-start'],
    ['in-progress without pr', ticket('1', 'in-progress'), {}, 'inFlight', 'wait', 'no-open-pr'],
    ['in-review without pr', ticket('1', 'in-review'), {}, 'awaitingHuman', 'human', 'in-review-without-pr'],
    ['merged pr, ticket open', ticket('1', 'in-review'), { prs: [pr('1', 5, 'merged')] }, 'inFlight', 'close', 'merged-pending-close'],
    ['ready decision', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: ready() }) }, 'mergeable', 'merge', 'policy-ready'],
    ['unresolved threads', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('unresolved-threads')) }) }, 'inFlight', 'remediate', 'unresolved-threads'],
    ['changes needed', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('verdict-not-approved', 'agent', 'reviewer outcome is CHANGES_NEEDED')) }) }, 'inFlight', 'remediate', 'verdict-not-approved'],
    ['incomplete verdict', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('verdict-not-approved', 'agent', 'reviewer outcome is INCOMPLETE')) }) }, 'inFlight', 'wait', 'verdict-not-approved'],
    ['conflicting', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('conflicting')) }) }, 'inFlight', 'remediate', 'conflicting'],
    ['behind', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('behind')) }) }, 'inFlight', 'remediate', 'behind'],
    ['checks failed', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('checks-failed')) }) }, 'inFlight', 'remediate', 'checks-failed'],
    ['checks pending', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('checks-pending')) }) }, 'inFlight', 'wait', 'checks-pending'],
    ['unknown merge state', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('merge-state-unknown')) }) }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['draft', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('draft')) }) }, 'inFlight', 'remediate', 'draft'],
    ['checks truncated', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('checks-truncated')) }) }, 'awaitingHuman', 'human', 'checks-truncated'],
    ['todo with a merged pr', ticket('1'), { prs: [pr('1', 5, 'merged')] }, 'inFlight', 'close', 'merged-pending-close'],
    ['todo with an open pr', ticket('1'), { prs: [pr('1', 5)], decisions: keyed({ 5: ready() }) }, 'mergeable', 'merge', 'policy-ready'],
    ['in review, no pr host', ticket('1', 'in-review'), { prSignals: 'unconfigured' }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['in progress, pr host failed', ticket('1', 'in-progress'), { prSignals: 'failed' }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['todo, no pr host', ticket('1'), { prSignals: 'unconfigured' }, 'startable', 'start', 'ready-to-start'],
    ['todo, pr host failed', ticket('1'), { prSignals: 'failed' }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['hold label', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('hold-label', 'human')) }) }, 'awaitingHuman', 'human', 'hold-label'],
    ['human beats fixable', ticket('1', 'in-review'), { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(blocker('checks-failed'), blocker('policy-never', 'human')) }) }, 'awaitingHuman', 'human', 'checks-failed'],
    ['no decision supplied', ticket('1', 'in-review'), { prs: [pr('1', 5)] }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['closed pr only', ticket('1', 'in-review'), { prs: [pr('1', 5, 'closed')] }, 'awaitingHuman', 'human', 'in-review-without-pr'],
    ['external blocker', ticket('1', 'open', ['X-9']), { externalBlockerStatus: { 'X-9': 'open' } }, 'blocked', 'none', 'external-blocker'],
    ['unknown external blocker', ticket('1', 'open', ['X-9']), {}, 'blocked', 'none', 'external-blocker'],
    ['done external blocker', ticket('1', 'open', ['X-9']), { externalBlockerStatus: { 'X-9': 'done' } }, 'startable', 'start', 'ready-to-start'],
    ['repository unset in a mixed mission', { ...ticket('1'), repositoryProblem: 'unset' }, {}, 'awaitingHuman', 'human', 'repository-unset'],
    ['repository without a clone', { ...inRepository(ticket('1'), 'acme/api'), clonePaths: [], repositoryProblem: 'no-clone' }, {}, 'awaitingHuman', 'human', 'repository-no-clone'],
    ['blocked todo ticket whose repository has no clone', { ...inRepository(ticket('1', 'open', ['2']), 'acme/api'), clonePaths: [], repositoryProblem: 'no-clone' }, {}, 'awaitingHuman', 'human', 'repository-no-clone'],
    [
      'repository with several clones',
      { ...inRepository(ticket('1'), 'acme/api'), clonePaths: ['/a/api', '/b/api'], repositoryProblem: 'ambiguous-clone' },
      {},
      'awaitingHuman',
      'human',
      'repository-ambiguous-clone',
    ],
    ['pr read failed for the ticket repository', inRepository(ticket('1', 'in-review'), 'acme/api'), { prSignalsByRepository: { 'acme/api': 'failed' } }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['todo ticket, pr read failed for its repository', inRepository(ticket('1'), 'acme/api'), { prSignalsByRepository: { 'acme/api': 'failed' } }, 'inFlight', 'wait', 'merge-state-unknown'],
    ['todo ticket, other repository failed', inRepository(ticket('1'), 'acme/api'), { prSignalsByRepository: { 'acme/web': 'failed' } }, 'startable', 'start', 'ready-to-start'],
  ]

  it.each(cases)('%s', (_name, subject, extra, bucket, action, code) => {
    const status = run([subject], [[subject.id]], extra)
    const item = only(status)
    expect(status[bucket as 'done'].map((i) => i.ticket.id)).toEqual(['1'])
    expect(item?.action).toBe(action)
    expect(item?.reasons.map((r) => r.code)).toContain(code)
    expect(status.counts[bucket as 'done']).toBe(1)
  })
})

describe('MissionClassifier closes', () => {
  const epic = (status = 'open') => [{ id: 'E1', title: 'Epic', status }]

  it('reports an open epic whose tickets are all done as close/epic-complete and holds complete false', () => {
    const tickets = [ticket('1', 'closed'), ticket('2', 'done')]
    const status = run(tickets, [], { epics: epic() })
    const item = status.inFlight[0]
    expect(item?.action).toBe('close')
    expect(item?.reasons.map((r) => r.code)).toEqual(['epic-complete'])
    expect(item?.ticket).toMatchObject({ id: 'E1', epicId: 'E1' })
    expect(status.next).toEqual(['close'])
    expect(status.complete).toBe(false)
  })

  it('is complete once the epic is closed', () => {
    const status = run([ticket('1', 'closed')], [], { epics: epic('closed') })
    expect(status.complete).toBe(true)
    expect(status.next).toEqual([])
  })

  it('does not close an epic that still has an open ticket', () => {
    const tickets = [ticket('1', 'closed'), ticket('2')]
    const status = run(tickets, [['2']], { epics: epic() })
    expect(status.inFlight).toEqual([])
    expect(status.complete).toBe(false)
  })

  it('keeps an epic close in a subset mission that covers one of its tickets', () => {
    const tickets = [ticket('1', 'closed'), ticket('2', 'closed')]
    const stored: MissionRun = { v: 2, trackerIdentity: 'github:acme/widgets', scope: 'epic', id: 'E1', goAhead: { givenAt: '2026-12-10T00:00:00Z', trustedLogins: [], baseBranch: null, bases: {}, subset: ['1'] }, settled: [] }
    const status = run(tickets, [], { epics: epic(), run: stored })
    expect(status.inFlight[0]?.excludedBy).toBeNull()
    expect(status.next).toEqual(['close'])
  })

  it('reports a closed ticket with a non-done status label as close/closed-with-stale-status', () => {
    const status = run([staleLabelled('1', ['in-review'])], [])
    const item = status.inFlight[0]
    expect(item?.action).toBe('close')
    expect(item?.reasons.map((r) => r.code)).toEqual(['closed-with-stale-status'])
    expect(status.complete).toBe(false)
    expect(status.next).toEqual(['close'])
  })

  it('treats a closed ticket with a done status label as done', () => {
    const status = run([staleLabelled('1', ['closed'])], [])
    expect(status.done[0]?.action).toBe('none')
    expect(status.complete).toBe(true)
  })

  const closeSettled = (id: string, headSha: string | null = null) => [{ ticket: id, action: 'close' as const, headSha, reason: 'close given up', settledAt: '2026-12-07T11:00:00Z' }]
  const storedRun = (subset: string[] | null, settled: MissionRun['settled']): MissionRun => ({
    v: 2,
    trackerIdentity: 'github:acme/widgets',
    scope: 'epic',
    id: 'E1',
    goAhead: { givenAt: '2026-12-10T00:00:00Z', trustedLogins: [], baseBranch: null, bases: {}, subset },
    settled,
  })

  it('does not hold complete false for a close outside the subset', () => {
    const status = run([staleLabelled('1', ['in-review']), ticket('2', 'closed')], [], { run: storedRun(['2'], []) })
    const item = status.inFlight.find((i) => i.ticket.id === '1')
    expect(item).toMatchObject({ action: 'close', excludedBy: 'subset' })
    expect(status.complete).toBe(true)
  })

  it('does not hold complete false for a settled close', () => {
    const status = run([staleLabelled('1', ['in-review'])], [], { run: storedRun(null, closeSettled('1')) })
    expect(status.inFlight[0]).toMatchObject({ action: 'close', excludedBy: 'settled' })
    expect(status.complete).toBe(true)
  })

  it('does not hold complete false for a merged-but-open ticket whose close is settled', () => {
    const status = run([ticket('1')], [['1']], { prs: [pr('1', 5, 'merged')], run: storedRun(null, closeSettled('1', 'a'.repeat(40))) })
    expect(status.inFlight[0]).toMatchObject({ action: 'close', excludedBy: 'settled' })
    expect(status.inFlight[0]?.ticket.status).not.toBe('done')
    expect(status.complete).toBe(true)
  })

  it('keeps complete false for an included close', () => {
    const status = run([staleLabelled('1', ['in-review'])], [], { run: storedRun(null, []) })
    expect(status.inFlight[0]).toMatchObject({ action: 'close', excludedBy: null })
    expect(status.complete).toBe(false)
  })
})

describe('MissionClassifier held runs', () => {
  const stored: MissionRun = {
    v: 2,
    trackerIdentity: 'github:acme/widgets',
    scope: 'epic',
    id: 'E1',
    goAhead: { givenAt: '2026-12-10T00:00:00Z', trustedLogins: [], baseBranch: null, bases: {}, subset: null },
    settled: [],
  }

  it('reports the hold on the run without changing next', () => {
    const held = { at: '2026-12-11T00:00:00Z', by: 'octocat' }
    const status = run([ticket('1')], [['1']], { run: { ...stored, held } })
    expect(status).toMatchObject({ next: ['start'], run: { held } })
  })

  it('reports a run stored without a hold as not held', () => {
    expect(run([ticket('1')], [['1']], { run: stored })).toMatchObject({ run: { held: null } })
  })
})

describe('MissionClassifier across repositories', () => {
  it('starts a foreign tracker ticket whose clone was found, like any other ticket', () => {
    const foreign = inRepository(ticket('other-org/other-repo#7'), 'other-org/other-repo')
    const status = run([foreign], [[foreign.id]])
    expect(status.startable.map((item) => [item.ticket.id, item.action, item.repository])).toEqual([['other-org/other-repo#7', 'start', 'other-org/other-repo']])
    expect(only(status)?.reasons.map((reason) => reason.code)).toEqual(['ready-to-start'])
  })

  it('gives a foreign tracker ticket with no clone the repository-no-clone treatment', () => {
    const foreign: MissionTicket = { ...ticket('other-org/other-repo#7'), repository: 'other-org/other-repo', resolvedRepository: 'other-org/other-repo', repositoryProblem: 'no-clone' }
    const item = only(run([foreign], [[foreign.id]]))
    expect(item?.action).toBe('human')
    expect(item?.reasons.map((reason) => reason.code)).toEqual(['repository-no-clone'])
  })

  it('matches a pull request to a qualified ticket id', () => {
    const foreign = inRepository(ticket('other-org/other-repo#7', 'in-review'), 'other-org/other-repo')
    const status = run([foreign], [[foreign.id]], { prs: [pr('other-org/other-repo#7', 5, 'open', 'other-org/other-repo')], decisions: keyed({ 5: ready() }, 'other-org/other-repo') })
    expect(status.mergeable.map((item) => [item.ticket.id, item.pr?.number])).toEqual([['other-org/other-repo#7', 5]])
  })

  it('counts a foreign tracker ticket in flight toward maxTicketsInFlight', () => {
    const foreign = ['other-org/dash#1', 'other-org/dash#2'].map((id) => inRepository(ticket(id, 'in-progress'), 'other-org/dash'))
    const local = inRepository(ticket('1'), 'acme/api')
    const status = run([local, ...foreign], [[local.id], foreign.map((item) => item.id)], { maxTicketsInFlight: 2 })
    expect(status.startable).toEqual([])
    expect(status.blocked.find((item) => item.ticket.id === '1')?.reasons.map((reason) => reason.code)).toEqual(['wip-limit'])
  })

  it('keeps merge decisions of two repositories with the same pull request number apart', () => {
    const tickets = [inRepository(ticket('1', 'in-review'), 'acme/api'), inRepository(ticket('2', 'in-review'), 'acme/web')]
    const status = run(tickets, [['1', '2']], {
      prs: [pr('1', 5, 'open', 'acme/api'), pr('2', 5, 'open', 'acme/web')],
      decisions: { ...keyed({ 5: ready() }, 'acme/api'), ...keyed({ 5: blocked(blocker('behind')) }, 'acme/web') },
    })
    expect(status.mergeable.map((item) => item.ticket.id)).toEqual(['1'])
    expect(status.inFlight.map((item) => [item.ticket.id, item.action])).toEqual([['2', 'remediate']])
  })

  it('matches a ticket only to pull requests of its own repository', () => {
    const status = run([inRepository(ticket('1', 'in-review'), 'acme/api')], [['1']], { prs: [pr('1', 5, 'open', 'acme/web')] })
    expect(only(status)?.pr).toBeNull()
    expect(only(status)?.reasons[0]?.code).toBe('in-review-without-pr')
  })

  it('reports one repository failing without touching the other', () => {
    const tickets = [inRepository(ticket('1', 'in-review'), 'acme/api'), inRepository(ticket('2', 'in-review'), 'acme/web')]
    const status = run(tickets, [['1', '2']], {
      prs: [pr('2', 7, 'open', 'acme/web')],
      decisions: keyed({ 7: ready() }, 'acme/web'),
      prSignalsByRepository: { 'acme/api': 'failed', 'acme/web': 'available' },
    })
    expect(status.inFlight.map((item) => [item.ticket.id, item.reasons[0]?.code])).toEqual([['1', 'merge-state-unknown']])
    expect(status.mergeable.map((item) => item.ticket.id)).toEqual(['2'])
  })

  it('carries the resolved repository and clone path on each item and the repository summary on the status', () => {
    const repositories = [{ repository: 'acme/api', clonePath: '/clones/acme/api', signals: 'available' as const, policyMode: 'never' as const, warning: null }]
    const status = run([inRepository(ticket('1'), 'acme/api'), ticket('2', 'closed')], [['1']], { repositories })
    expect(status.startable[0]).toMatchObject({ repository: 'acme/api', clonePath: '/clones/acme/api' })
    expect(status.done[0]).toMatchObject({ repository: null, clonePath: null })
    expect(status.repositories).toEqual(repositories)
    expect(missionSnapshotSchema.parse(status)).toEqual(status)
  })

  it('gives an ambiguous repository its clone paths in the reason and no clone path on the item', () => {
    const subject = { ...inRepository(ticket('1'), 'acme/api'), clonePaths: ['/a/api', '/b/api'], repositoryProblem: 'ambiguous-clone' as const }
    const item = only(run([subject], [['1']]))
    expect(item?.clonePath).toBeNull()
    expect(item?.reasons).toHaveLength(1)
    expect(item?.reasons[0]?.detail).toContain('/a/api, /b/api')
  })
})

describe('MissionClassifier shape', () => {
  it('buckets blocked-by-ticket as waiting-on-blocker and sorts by wave then numeric id', () => {
    const tickets = [ticket('10'), ticket('9'), ticket('2', 'open', ['10']), ticket('3', 'closed')]
    const status = run(tickets, [['10', '9'], ['2']])
    expect(status.startable.map((i) => i.ticket.id)).toEqual(['9', '10'])
    expect(status.blocked[0]?.reasons[0]?.code).toBe('waiting-on-blocker')
    expect(status.done[0]?.wave).toBe(0)
    expect(status.counts).toEqual({ startable: 2, inFlight: 0, mergeable: 0, awaitingHuman: 0, blocked: 1, done: 1 })
    expect(missionSnapshotSchema.parse(status)).toEqual(status)
  })

  it('computes next and complete', () => {
    const tickets = [ticket('1'), ticket('2', 'in-review'), ticket('3', 'in-review'), ticket('4', 'in-review')]
    const status = run(tickets, [['1', '2', '3', '4']], {
      prs: [pr('2', 12), pr('3', 13), pr('4', 14, 'merged')],
      decisions: keyed({ 12: ready(), 13: blocked(blocker('behind')) }),
    })
    expect(status.next).toEqual(['close', 'merge', 'remediate', 'start'])
    expect(status.complete).toBe(false)
    const finished = run([ticket('1', 'done')], [])
    expect(finished.complete).toBe(true)
    expect(finished.next).toEqual([])
    expect(finished.epicInFlight).toBeNull()
  })

  it('picks the earliest started epic, else the first open one', () => {
    const tickets = [ticket('1', 'open', [], 'E1'), ticket('2', 'in-progress', [], 'E2'), ticket('3', 'open', [], 'E2')]
    const input = { scope: { kind: 'initiative' as const, id: 'I', title: 'Init' }, epicOrder: ['E1', 'E2'] }
    const started = run(tickets, [['1', '2', '3']], input)
    expect(started.epicInFlight).toBe('E2')
    expect(started.blocked.map((i) => [i.ticket.id, i.reasons[0]?.code])).toEqual([['1', 'epic-not-in-flight']])
    expect(started.startable.map((i) => i.ticket.id)).toEqual(['3'])
    const fresh = run([ticket('1', 'open', [], 'E1'), ticket('3', 'open', [], 'E2')], [['1', '3']], input)
    expect(fresh.epicInFlight).toBe('E1')
  })

  it('picks one pull request deterministically and warns', () => {
    const status = run([ticket('1', 'in-review')], [['1']], {
      prs: [pr('1', 20, 'merged'), pr('1', 7), pr('1', 9), pr('1', 30, 'closed')],
      decisions: keyed({ 9: ready() }),
    })
    expect(only(status)?.pr?.number).toBe(9)
    expect(status.warnings).toEqual(['ticket 1 matches 3 pull requests; using #9'])
  })

  it('reports cycles as sorted components and gives them a non-negative wave', () => {
    const tickets = [ticket('5', 'open', ['4']), ticket('4', 'open', ['5']), ticket('2', 'open', ['3']), ticket('3', 'open', ['2']), ticket('6', 'open', ['4']), ticket('1')]
    const status = run(tickets, [['1']])
    expect(status.cycles).toEqual([['2', '3'], ['4', '5']])
    expect(status.blocked.map((i) => [i.ticket.id, i.wave])).toEqual([['2', 1], ['3', 1], ['4', 1], ['5', 1], ['6', 1]])
  })

  it('does not count a done blocker in a cycle', () => {
    const tickets = [ticket('1', 'closed', ['2']), ticket('2', 'open', ['1'])]
    expect(run(tickets, [['2']]).cycles).toEqual([])
  })

  it('enforces output limits', () => {
    const long = 'x'.repeat(900)
    const many = Array.from({ length: 10 }, () => blocker('checks-pending', 'agent', long))
    const status = run([ticket('1', 'in-review')], [['1']], { prs: [pr('1', 5)], decisions: keyed({ 5: blocked(...many) }) })
    const reasons = only(status)?.reasons ?? []
    expect(reasons).toHaveLength(8)
    expect(reasons.every((r) => r.detail.length <= 200)).toBe(true)

    const tickets = Array.from({ length: 205 }, (_, i) => ticket(String(i + 1), 'closed'))
    const big = run(tickets, [], { plan: { waves: [], crossEpicEdges: [], warnings: Array.from({ length: 60 }, () => 'w') } })
    expect(big.done).toHaveLength(200)
    expect(big.counts.done).toBe(200)
    expect(big.warnings).toHaveLength(50)
    expect(big.warnings[0]).toMatch(/^bucket done has 205 tickets/)
    expect(big.complete).toBe(true)
  })

  it('blocks tickets in a cycle even when the plan has no waves', () => {
    const status = run([ticket('1', 'open', ['2']), ticket('2', 'open', ['1'])], [])
    expect(status.startable).toEqual([])
    expect(status.blocked.map((i) => [i.ticket.id, i.reasons[0]?.code])).toEqual([['1', 'waiting-on-blocker'], ['2', 'waiting-on-blocker']])
    expect(status.cycles).toEqual([['1', '2']])
  })

  it('drops cross-epic edges whose ids the v1 schema rejects, with a warning', () => {
    const edge = { ticket: '1', ticketEpic: 'E1', blockedBy: 'X-1', blockerEpic: 'E2', justification: null }
    const status = run([ticket('1')], [['1']], {
      plan: { waves: [], crossEpicEdges: [edge, { ...edge, blockedBy: 'y'.repeat(missionIdLimit + 1) }, { ...edge, ticket: '' }], warnings: [] },
    })
    expect(status.crossEpicEdges).toEqual([edge])
    expect(status.warnings).toContain('2 cross-epic edges have an empty or over-long id and are not listed')
  })
})

describe('MissionClassifier with real merge decisions', () => {
  it.each([
    ['CHANGES_NEEDED', 'remediate'],
    ['INCOMPLETE', 'wait'],
  ] as const)('a %s verdict from MergePolicyEvaluator maps to %s', (outcome, action) => {
    const signals = { ...pr('1', 5), checks: [{ name: 'ci', status: 'completed', conclusion: 'success' }], reviewerVerdict: { sha: 'a'.repeat(40), outcome } }
    const policy = MergePolicySchema.parse({ v: 1, mode: 'when-ready', reviewer: 'review-bot' })
    const decision = new MergePolicyEvaluator().evaluate(policy, signals)
    const status = run([ticket('1', 'in-review')], [['1']], { prs: [signals], decisions: keyed({ 5: decision }) })
    expect(only(status)?.action).toBe(action)
  })

  it('a usage-limit verdict from MergePolicyEvaluator maps to wait with reviewer-usage-limit', () => {
    const sha = 'a'.repeat(40)
    const signals = {
      ...pr('1', 5),
      checks: [{ name: 'review', status: 'completed', conclusion: 'failure' }],
      mergeStateStatus: 'UNSTABLE' as const,
      reviewerVerdict: { sha, outcome: 'INCOMPLETE' as const },
      reviewerUsageLimit: { resetsAt: '2026-11-30T07:00:00.000Z', resetText: null },
    }
    const policy = MergePolicySchema.parse({ v: 1, mode: 'when-ready', reviewer: 'review-bot' })
    const decision = new MergePolicyEvaluator().evaluate(policy, signals)
    const status = run([ticket('1', 'in-review')], [['1']], { prs: [signals], decisions: keyed({ 5: decision }) })
    expect(only(status)?.action).toBe('wait')
    expect(only(status)?.reasons.map((reason) => reason.code)).toEqual(['reviewer-usage-limit'])
  })

  it.each<[string, Partial<MissionPullRequest>, string]>([
    ['pending checks on a blocked branch', { mergeStateStatus: 'BLOCKED', checks: [{ name: 'ci', status: 'in_progress', conclusion: null }] }, 'wait'],
    ['open threads on a blocked branch', { mergeStateStatus: 'BLOCKED', unresolvedThreads: 1 }, 'remediate'],
    ['a blocked branch with nothing else to explain it', { mergeStateStatus: 'BLOCKED' }, 'human'],
    ['outdated threads only', { unresolvedThreads: 1, outdatedThreads: 1 }, 'remediate'],
  ])('%s maps to %s', (_name, patch, action) => {
    const signals: MissionPullRequest = {
      ...pr('1', 5),
      checks: [{ name: 'ci', status: 'completed', conclusion: 'success' }],
      reviewerVerdict: { sha: 'a'.repeat(40), outcome: 'APPROVED' },
      ...patch,
    }
    const policy = MergePolicySchema.parse({ v: 1, mode: 'when-ready', reviewer: 'review-bot' })
    const decision = new MergePolicyEvaluator().evaluate(policy, signals)
    const status = run([ticket('1', 'in-review')], [['1']], { prs: [signals], decisions: keyed({ 5: decision }) })
    expect(only(status)?.action).toBe(action)
  })
})

describe('MissionClassifier work-in-progress cap', () => {
  const inFlight = (id: string): [MissionTicket, MissionPullRequest] => [ticket(id, 'in-review'), pr(id, Number(id) + 100)]
  const openPrs = (ids: string[]) => ({
    tickets: ids.map((id) => inFlight(id)[0]),
    prs: ids.map((id) => inFlight(id)[1]),
    decisions: Object.fromEntries(ids.map((id) => [MergeDecisionKey.of(null, Number(id) + 100), blocked(blocker('checks-pending'))])),
  })
  const stored = (subset: string[] | null): MissionRun => ({
    v: 2,
    trackerIdentity: 'github:acme/widgets',
    scope: 'epic',
    id: 'E1',
    goAhead: { givenAt: '2026-12-07T10:00:00Z', trustedLogins: [], baseBranch: 'main', bases: {}, subset },
    settled: [],
  })

  it('stops the fourth start at three in flight and drops start from next', () => {
    const open = openPrs(['1', '2', '3'])
    const tickets = [...open.tickets, ticket('4')]
    const status = run(tickets, [['1', '2', '3', '4']], { prs: open.prs, decisions: open.decisions })
    const held = status.blocked.find((item) => item.ticket.id === '4')
    expect(held?.action).toBe('none')
    expect(held?.reasons.map((reason) => reason.code)).toEqual(['wip-limit'])
    expect(status.startable).toEqual([])
    expect(status.next).not.toContain('start')
    expect(missionSnapshotSchema.parse(status)).toEqual(status)
  })

  it('keeps only the earliest startable per free slot', () => {
    const open = openPrs(['1', '2'])
    const tickets = [...open.tickets, ticket('5'), ticket('3'), ticket('4')]
    const status = run(tickets, [['1', '2', '3', '4', '5']], { prs: open.prs, decisions: open.decisions })
    expect(status.startable.map((item) => item.ticket.id)).toEqual(['3'])
    expect(status.blocked.map((item) => [item.ticket.id, item.reasons[0]?.code])).toEqual([['4', 'wip-limit'], ['5', 'wip-limit']])
  })

  it('prefers subset tickets for the free slot', () => {
    const open = openPrs(['1', '2'])
    const tickets = [...open.tickets, ticket('3'), ticket('4')]
    const status = run(tickets, [['1', '2', '3', '4']], { prs: open.prs, decisions: open.decisions, run: stored(['4']) })
    expect(status.startable.map((item) => item.ticket.id)).toEqual(['4'])
    expect(status.blocked.map((item) => item.ticket.id)).toEqual(['3'])
  })

  it('gives the free slot to a start that is not already settled', () => {
    const open = openPrs(['1', '2'])
    const settled = [{ ticket: '3', action: 'start' as const, headSha: null, reason: 'start requested', settledAt: '2026-12-07T11:00:00Z' }]
    const status = run([...open.tickets, ticket('3'), ticket('4')], [['1', '2', '3', '4']], {
      prs: open.prs,
      decisions: open.decisions,
      maxTicketsInFlight: 3,
      run: { ...stored(null), settled },
    })
    expect(status.startable.map((item) => item.ticket.id)).toEqual(['4'])
    expect(status.next).toContain('start')
    expect(status.blocked.map((item) => [item.ticket.id, item.action, item.reasons[0]?.code])).toEqual([['3', 'none', 'wip-limit']])
  })

  it('counts a settled pull request and one outside the subset', () => {
    const open = openPrs(['1', '2', '3'])
    const settled = [{ ticket: '1', action: 'wait' as const, headSha: 'a'.repeat(40), reason: 'parked', settledAt: '2026-12-07T11:00:00Z' }]
    const status = run([...open.tickets, ticket('4')], [['1', '2', '3', '4']], {
      prs: open.prs,
      decisions: open.decisions,
      run: { ...stored(['4']), settled },
    })
    expect(status.startable).toEqual([])
    expect(status.blocked.map((item) => item.reasons[0]?.code)).toEqual(['wip-limit'])
  })

  it('counts in progress and in review without a pull request', () => {
    const tickets = [ticket('1', 'in-progress'), ticket('2', 'in-review'), ticket('3', 'in-progress'), ticket('4')]
    const status = run(tickets, [['1', '2', '3', '4']])
    expect(status.blocked.map((item) => item.reasons[0]?.code)).toEqual(['wip-limit'])
  })

  it('does not count a merged ticket awaiting close', () => {
    const open = openPrs(['1', '2'])
    const tickets = [...open.tickets, ticket('3', 'in-review'), ticket('4')]
    const status = run(tickets, [['1', '2', '3', '4']], { prs: [...open.prs, pr('3', 103, 'merged')], decisions: open.decisions })
    expect(status.startable.map((item) => item.ticket.id)).toEqual(['4'])
  })

  it('honours a custom cap', () => {
    const open = openPrs(['1'])
    const status = run([...open.tickets, ticket('2')], [['1', '2']], { prs: open.prs, decisions: open.decisions, maxTicketsInFlight: 1 })
    expect(status.startable).toEqual([])
    expect(status.blocked[0]?.reasons[0]?.detail).toBe('1 tickets in flight; maxTicketsInFlight is 1')
  })
})

describe('MissionClassifier with a stored run', () => {
  const goAhead = { givenAt: '2026-12-07T10:00:00Z', trustedLogins: ['reviewer'], baseBranch: 'main', bases: {}, subset: null }
  const settledAt = '2026-12-07T11:00:00Z'
  const stored = (settled: MissionRun['settled'], subset: string[] | null = null): MissionRun => ({
    v: 2,
    trackerIdentity: 'github:acme/widgets',
    scope: 'epic',
    id: 'E1',
    goAhead: { ...goAhead, subset },
    settled,
  })

  it('reports no run when none is stored', () => {
    expect(run([ticket('1')], [['1']]).run).toBeNull()
  })

  it('returns the go-ahead and leaves a holding settled item out of next', () => {
    const tickets = [ticket('1'), ticket('2', 'in-review')]
    const status = run(tickets, [['1', '2']], {
      prs: [pr('2', 5)],
      decisions: keyed({ 5: ready() }),
      run: stored([{ ticket: '2', action: 'merge', headSha: 'a'.repeat(40), reason: 'merge queued', settledAt }]),
    })

    expect(status.run?.goAhead).toEqual(goAhead)
    expect(status.run?.settled).toEqual([{ ticket: '2', action: 'merge', headSha: 'a'.repeat(40), reason: 'merge queued', settledAt, holds: true }])
    expect(status.mergeable.map((item) => [item.ticket.id, item.excludedBy])).toEqual([['2', 'settled']])
    expect(status.startable.map((item) => [item.ticket.id, item.excludedBy])).toEqual([['1', null]])
    expect(status.next).toEqual(['start'])
    expect(missionSnapshotSchema.parse(status)).toEqual(status)
  })

  it('puts a settled item back in next once its action or pull request head changes, keeping the reason', () => {
    const tickets = [ticket('2', 'in-review')]
    const newHead = { ...pr('2', 5), headSha: 'b'.repeat(40) }
    const settled = [{ ticket: '2', action: 'remediate' as const, headSha: 'a'.repeat(40), reason: 'remediation did not clear it', settledAt }]

    const sameHead = run(tickets, [['2']], { prs: [pr('2', 5)], decisions: keyed({ 5: blocked(blocker('unresolved-threads')) }), run: stored(settled) })
    expect(sameHead.next).toEqual([])
    expect(sameHead.run?.settled[0]?.holds).toBe(true)

    const movedHead = run(tickets, [['2']], { prs: [newHead], decisions: keyed({ 5: blocked(blocker('unresolved-threads')) }), run: stored(settled) })
    expect(movedHead.next).toEqual(['remediate'])
    expect(movedHead.run?.settled[0]).toMatchObject({ reason: 'remediation did not clear it', holds: false })

    const newAction = run(tickets, [['2']], { prs: [pr('2', 5)], decisions: keyed({ 5: ready() }), run: stored(settled) })
    expect(newAction.next).toEqual(['merge'])
    expect(newAction.run?.settled[0]?.holds).toBe(false)
  })

  it('leaves tickets outside the subset out of next but still lists them', () => {
    const tickets = [ticket('1'), ticket('2')]
    const status = run(tickets, [['1', '2']], { run: stored([], ['2']), prs: [] })
    expect(status.startable.map((item) => [item.ticket.id, item.excludedBy])).toEqual([['1', 'subset'], ['2', null]])

    const onlyFirst = run([ticket('1', 'in-review'), ticket('2')], [['1', '2']], { prs: [pr('1', 5)], decisions: keyed({ 5: ready() }), run: stored([], ['2']) })
    expect(onlyFirst.next).toEqual(['start'])
  })

  it('truncates an over-long ticket and scope title to the standards limit and still parses', () => {
    const long = 'x'.repeat(missionTitleLimit + 50)
    const tickets = [{ ...ticket('1'), title: long }]
    const status = run(tickets, [['1']], { scope: { kind: 'epic', id: 'E1', title: long } })
    expect(status.scope.title.length).toBeLessThanOrEqual(missionTitleLimit)
    expect(only(status)?.ticket.title.length).toBeLessThanOrEqual(missionTitleLimit)
    expect(missionSnapshotSchema.safeParse(status).success).toBe(true)
  })

  it('keeps subset tickets listed when a bucket is truncated', () => {
    const tickets = Array.from({ length: 201 }, (_, index) => ticket(String(index + 1)))
    const status = run(tickets, [tickets.map((entry) => entry.id)], { run: stored([], ['201']), maxTicketsInFlight: 1000 })
    expect(status.startable).toHaveLength(200)
    expect(status.startable.map((item) => item.ticket.id)).toContain('201')
    expect(status.startable.map((item) => item.ticket.id)).not.toContain('200')
    expect(status.next).toEqual(['start'])
  })

  it('keeps an actionable item listed when waiting items fill a truncated bucket', () => {
    const tickets = [...Array.from({ length: 200 }, (_, index) => ticket(String(index + 1), 'in-progress')), ticket('201', 'in-review')]
    const status = run(tickets, [tickets.map((entry) => entry.id)], { prs: [pr('201', 5, 'merged')], run: stored([]) })
    expect(status.inFlight).toHaveLength(200)
    expect(status.inFlight.find((item) => item.ticket.id === '201')?.action).toBe('close')
    expect(status.next).toEqual(['close'])
  })

  it('tells same-action tickets apart: only the subset ticket counts', () => {
    const tickets = [ticket('1', 'in-review'), ticket('2', 'in-review')]
    const status = run(tickets, [['1', '2']], { prs: [pr('1', 5), pr('2', 6)], decisions: keyed({ 5: ready(), 6: ready() }), run: stored([], ['2']) })
    expect(status.next).toEqual(['merge'])
    expect(status.mergeable.map((item) => [item.ticket.id, item.excludedBy])).toEqual([['1', 'subset'], ['2', null]])
  })

  it('opens the first epic with an open subset ticket, but keeps an epic already in flight', () => {
    const tickets = [ticket('1', 'open', [], 'E1'), ticket('2', 'open', [], 'E2')]
    const initiative = (extra: Partial<MissionClassifierInput>) =>
      run(tickets, [['1', '2']], { scope: { kind: 'initiative', id: 'I1', title: 'Initiative' }, epicOrder: ['E1', 'E2'], ...extra })

    const subsetInSecond = initiative({ run: stored([], ['2']) })
    expect(subsetInSecond.epicInFlight).toBe('E2')
    expect(subsetInSecond.next).toEqual(['start'])
    expect(subsetInSecond.startable.map((item) => item.ticket.id)).toEqual(['2'])

    const started = initiative({ tickets: [ticket('1', 'in-progress', [], 'E1'), ticket('2', 'open', [], 'E2')], run: stored([], ['2']) })
    expect(started.epicInFlight).toBe('E1')
    expect(started.next).toEqual([])

    expect(initiative({ run: stored([], ['3']) }).epicInFlight).toBe('E1')
  })
})

describe('MissionClassifier planned wave', () => {
  const tickets = [ticket('1', 'closed'), ticket('2', 'closed', ['1']), ticket('3', 'open', ['2'])]
  const plannedWaves = new Map([['1', 0], ['2', 1], ['3', 2]])
  const items = (status: MissionSnapshot) => [...status.startable, ...status.blocked, ...status.done]

  it('reports the planned wave beside the wave, finished tickets included', () => {
    const status = run(tickets, [['3']], { plannedWaves })

    expect(items(status)).toMatchObject([
      { ticket: { id: '3' }, wave: 0, plannedWave: 2 },
      { ticket: { id: '1' }, wave: 0, plannedWave: 0 },
      { ticket: { id: '2' }, wave: 0, plannedWave: 1 },
    ])
  })

  it('leaves every other field as it is without planned waves', () => {
    const withWaves = run(tickets, [['3']], { plannedWaves })
    const without = run(tickets, [['3']])

    expect(withWaves).toMatchObject(without)
    expect(items(without).some((item) => 'plannedWave' in item)).toBe(false)
  })

  it('gives the close item of a completed epic no planned wave', () => {
    const status = run([ticket('1', 'closed')], [], {
      plannedWaves: new Map([['1', 0]]),
      epics: [{ id: 'E1', title: 'Epic', status: 'open' }],
    })

    expect(status.inFlight).toHaveLength(1)
    expect(status.inFlight[0]).not.toHaveProperty('plannedWave')
  })
})
