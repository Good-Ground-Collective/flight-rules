import { describe, expect, it, vi } from 'vitest'
import type { CloneLocator } from '../../../git/clone-locator/clone-locator.js'
import type { CloneLocation } from '../../../git/clone-locator/clone-locator.schema.js'
import { MergePolicySchema } from '../../../pr/merge-policy/merge-policy.schema.js'
import type { MergePolicySource } from '../../../pr/merge-policy/repository-merge-policy-source.js'
import type { PullRequestHost } from '../../../pr/pull-request-host/pull-request-host.js'
import type { PullRequestSignals } from '../../../pr/pull-request-host/pull-request-signals.schema.js'
import type { TaskTracker } from '../../task-tracker/task-tracker.js'
import { TrackerMissionStatusReader, type MissionScope } from '../mission-status-reader.js'
import type { MissionScopeTicket } from '../mission-repository-resolver.js'

const sha = 'a'.repeat(40)
const launch = '/clones/launch'

const signals = (ticket: string, number: number): PullRequestSignals => ({
  ticket,
  number,
  url: `https://github.com/acme/x/pull/${number}`,
  title: `feat(${ticket}): x`,
  state: 'open',
  isDraft: false,
  headSha: sha,
  headRefName: `feat/${ticket}-x`,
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
})

const ticket = (id: string, status: string, repository: string | null = null): MissionScopeTicket => ({ id, title: `Ticket ${id}`, status, epicId: 'E1', repository, blockedBy: [] })

const host = (prs: PullRequestSignals[], overrides: Partial<PullRequestHost> = {}): PullRequestHost =>
  ({
    defaultBranch: vi.fn().mockResolvedValue('main'),
    pullRequestSignalsForTickets: vi.fn().mockResolvedValue(prs),
    ...overrides,
  }) as unknown as PullRequestHost

const policySource = (origin: string, mode: 'never' | 'when-ready' = 'when-ready'): MergePolicySource => ({
  read: async () => ({ policy: MergePolicySchema.parse(mode === 'never' ? { v: 1 } : { v: 1, mode, reviewer: 'review[bot]' }), warning: null }),
  originRepository: async () => `github.com/${origin}`,
})

const locator = (locations: Record<string, CloneLocation>): CloneLocator => ({
  locate: async (repository) => locations[repository] ?? { repository, status: 'missing', paths: [] },
})

const found = (repository: string, path: string): CloneLocation => ({ repository, status: 'found', paths: [path] })

const scope = (tickets: MissionScopeTicket[]): MissionScope => ({
  kind: 'epic',
  id: 'E1',
  title: 'Epic',
  epicOrder: ['E1'],
  tickets,
  plan: { waves: [tickets.map((entry) => ({ id: entry.id, status: entry.status, blockedBy: [], repository: entry.repository }))], crossEpicEdges: [], warnings: [] },
})

interface Fixture {
  tickets: MissionScopeTicket[]
  hosts?: Record<string, PullRequestHost>
  clones?: Record<string, CloneLocation>
  origins?: Record<string, string>
  repo?: string
}

const read = (fixture: Fixture) => {
  const sources = new Map<string, MergePolicySource>()
  const getMergePolicySource = vi.fn((cwd: string): MergePolicySource => {
    const source = sources.get(cwd) ?? policySource(fixture.origins?.[cwd] ?? 'unknown/unknown')
    sources.set(cwd, source)
    return source
  })
  const reader = new TrackerMissionStatusReader({
    getTracker: () => ({}) as TaskTracker,
    getPrHostFor: (repository) => fixture.hosts?.[repository] ?? host([]),
    getCloneLocator: () => locator(fixture.clones ?? {}),
    getMergePolicySource,
    getConfig: () => ({ ...(fixture.repo === undefined ? {} : { repo: fixture.repo }), inReviewStatus: 'In Review' }),
    cwd: launch,
  })
  return { status: reader.read(scope(fixture.tickets)), getMergePolicySource }
}

const itemsOf = (status: Awaited<ReturnType<typeof read>['status']>) => [...status.startable, ...status.inFlight, ...status.mergeable, ...status.awaitingHuman, ...status.blocked, ...status.done]

describe('TrackerMissionStatusReader across repositories', () => {
  it('reads a mission with no repository fields from the configured repo and the launch clone', async () => {
    const api = host([signals('1', 5)])
    const { status, getMergePolicySource } = read({ repo: 'acme/api', tickets: [ticket('1', 'In Review')], hosts: { 'acme/api': api }, origins: { [launch]: 'acme/api' } })
    const result = await status

    expect(result.mergeable.map((item) => [item.ticket.id, item.repository, item.clonePath])).toEqual([['1', 'acme/api', launch]])
    expect(result.repositories).toEqual([{ repository: 'acme/api', clonePath: launch, signals: 'available', policyMode: 'when-ready', warning: null }])
    expect(getMergePolicySource).toHaveBeenCalledWith(launch, 'main')
  })

  it('makes an unset ticket human in a mixed mission and never guesses its repository', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review'), ticket('2', 'In Review', 'acme/web')],
      hosts: { 'acme/web': host([signals('2', 5)]) },
      clones: { 'acme/web': found('acme/web', '/clones/web') },
      origins: { '/clones/web': 'acme/web' },
    })
    const result = await status

    expect(result.awaitingHuman.map((item) => [item.ticket.id, item.reasons.map((reason) => reason.code), item.repository])).toEqual([['1', ['repository-unset'], null]])
    expect(result.mergeable.map((item) => [item.ticket.id, item.clonePath])).toEqual([['2', '/clones/web']])
  })

  it('makes a ticket human when its repository has no clone, and reads nothing for it', async () => {
    const web = host([])
    const { status } = read({ repo: 'acme/api', tickets: [ticket('1', 'In Review', 'acme/web')], hosts: { 'acme/web': web } })
    const result = await status

    expect(itemsOf(result)[0]).toMatchObject({ action: 'human', repository: 'acme/web', clonePath: null })
    expect(itemsOf(result)[0]?.reasons.map((reason) => reason.code)).toEqual(['repository-no-clone'])
    expect(web.pullRequestSignalsForTickets).not.toHaveBeenCalled()
    expect(result.repositories).toMatchObject([{ repository: 'acme/web', clonePath: null, signals: 'unread', policyMode: null }])
  })

  it('names every clone path when a repository has several', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review', 'acme/web')],
      clones: { 'acme/web': { repository: 'acme/web', status: 'ambiguous', paths: ['/a/web', '/b/web'] } },
    })
    const item = itemsOf(await status)[0]

    expect(item?.reasons.map((reason) => reason.code)).toEqual(['repository-ambiguous-clone'])
    expect(item?.reasons[0]?.detail).toContain('/a/web, /b/web')
    expect(item?.clonePath).toBeNull()
  })

  it('carries the locator reason into the item detail and the repository warning', async () => {
    const reason = '/x/web is a clone of github.com/someone/web, not acme/web'
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review', 'acme/web')],
      clones: { 'acme/web': { repository: 'acme/web', status: 'ambiguous', paths: ['/x/web'], reason } },
    })
    const result = await status

    expect(itemsOf(result)[0]?.reasons[0]?.detail).toContain(reason)
    expect(result.repositories[0]?.warning).toContain(reason)
  })

  it('keeps two repositories that both have pull request 5 independent', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review', 'acme/api'), ticket('2', 'In Review', 'acme/web')],
      hosts: { 'acme/api': host([signals('1', 5)]), 'acme/web': host([signals('2', 5)]) },
      clones: { 'acme/web': found('acme/web', '/clones/web') },
      origins: { [launch]: 'acme/api', '/clones/web': 'acme/web' },
    })
    const result = await status

    expect(result.mergeable.map((item) => item.ticket.id)).toEqual(['1', '2'])
  })

  it('applies each repository its own merge policy', async () => {
    const sources: Record<string, MergePolicySource> = { [launch]: policySource('acme/api'), '/clones/web': policySource('acme/web', 'never') }
    const reader = new TrackerMissionStatusReader({
      getTracker: () => ({}) as TaskTracker,
      getPrHostFor: (repository) => host([signals(repository === 'acme/api' ? '1' : '2', 5)]),
      getCloneLocator: () => locator({ 'acme/web': found('acme/web', '/clones/web') }),
      getMergePolicySource: (cwd) => sources[cwd] as MergePolicySource,
      getConfig: () => ({ repo: 'acme/api', inReviewStatus: 'In Review' }),
      cwd: launch,
    })
    const result = await reader.read(scope([ticket('1', 'In Review', 'acme/api'), ticket('2', 'In Review', 'acme/web')]))

    expect(result.mergeable.map((item) => item.ticket.id)).toEqual(['1'])
    expect(result.awaitingHuman.map((item) => [item.ticket.id, item.reasons[0]?.code])).toEqual([['2', 'policy-never']])
  })

  it('confines a failed read to its repository and warns by name', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review', 'acme/api'), ticket('2', 'In Progress', 'acme/web'), ticket('3', 'To Do', 'acme/web'), ticket('4', 'To Do', 'acme/api')],
      hosts: { 'acme/api': host([signals('1', 5)]), 'acme/web': host([], { pullRequestSignalsForTickets: vi.fn().mockRejectedValue(new Error('rate limited')) }) },
      clones: { 'acme/web': found('acme/web', '/clones/web') },
      origins: { [launch]: 'acme/api', '/clones/web': 'acme/web' },
    })
    const result = await status

    expect(result.mergeable.map((item) => item.ticket.id)).toEqual(['1'])
    expect(result.startable.map((item) => item.ticket.id)).toEqual(['4'])
    expect(result.inFlight.map((item) => [item.ticket.id, item.action, item.reasons[0]?.code])).toEqual([
      ['2', 'wait', 'merge-state-unknown'],
      ['3', 'wait', 'merge-state-unknown'],
    ])
    expect(result.warnings).toContain('PR signals were unavailable for acme/web: rate limited')
    expect(result.repositories.map((entry) => [entry.repository, entry.signals])).toEqual([
      ['acme/api', 'available'],
      ['acme/web', 'failed'],
    ])
  })

  it('reads repositories concurrently', async () => {
    const order: string[] = []
    const slow = (name: string) =>
      host([], {
        defaultBranch: vi.fn(async () => {
          order.push(`start ${name}`)
          await new Promise((resolve) => setTimeout(resolve, 10))
          order.push(`end ${name}`)
          return 'main'
        }),
      })
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review', 'acme/api'), ticket('2', 'In Review', 'acme/web')],
      hosts: { 'acme/api': slow('api'), 'acme/web': slow('web') },
      clones: { 'acme/web': found('acme/web', '/clones/web') },
      origins: { [launch]: 'acme/api', '/clones/web': 'acme/web' },
    })
    await status

    expect(order.slice(0, 2).sort()).toEqual(['start api', 'start web'])
  })

  it('uses the located clone, not the launch directory, when the launch origin is another repository', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review')],
      hosts: { 'acme/api': host([signals('1', 5)]) },
      clones: { 'acme/api': found('acme/api', '/clones/api') },
      origins: { [launch]: 'someone/else', '/clones/api': 'acme/api' },
    })
    const result = await status

    expect(result.mergeable.map((item) => [item.ticket.id, item.clonePath])).toEqual([['1', '/clones/api']])
    expect(result.repositories).toEqual([{ repository: 'acme/api', clonePath: '/clones/api', signals: 'available', policyMode: 'when-ready', warning: null }])
  })

  it('gives repository-no-clone when the launch origin is another repository and no clone is located', async () => {
    const { status } = read({ repo: 'acme/api', tickets: [ticket('1', 'In Review')], origins: { [launch]: 'someone/else' } })
    const item = itemsOf(await status)[0]

    expect(item?.reasons.map((reason) => reason.code)).toEqual(['repository-no-clone'])
    expect(item?.clonePath).toBeNull()
  })

  it('names the clones when the launch origin is another repository and several are located', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review')],
      clones: { 'acme/api': { repository: 'acme/api', status: 'ambiguous', paths: ['/a/api', '/b/api'] } },
      origins: { [launch]: 'someone/else' },
    })
    const item = itemsOf(await status)[0]

    expect(item?.reasons.map((reason) => reason.code)).toEqual(['repository-ambiguous-clone'])
    expect(item?.reasons[0]?.detail).toContain('/a/api, /b/api')
  })

  it('ignores a merge policy from a clone whose origin is another repository and warns', async () => {
    const { status } = read({
      repo: 'acme/api',
      tickets: [ticket('1', 'In Review', 'acme/web')],
      hosts: { 'acme/web': host([signals('1', 5)]) },
      clones: { 'acme/web': found('acme/web', '/clones/web') },
      origins: { '/clones/web': 'someone/web' },
    })
    const result = await status

    expect(itemsOf(result)[0]?.reasons.map((reason) => reason.code)).toContain('policy-never')
    expect(result.repositories[0]).toMatchObject({ repository: 'acme/web', policyMode: 'never' })
    expect(result.repositories[0]?.warning).toContain('acme/web: the origin remote (github.com/someone/web) is not acme/web')
    expect(result.warnings.some((warning) => warning.includes('merging is disabled'))).toBe(true)
  })
})
