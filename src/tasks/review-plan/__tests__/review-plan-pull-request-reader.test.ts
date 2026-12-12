import { describe, expect, it, vi } from 'vitest'
import type { OpenPullRequest, PullRequestHost } from '../../../pr/pull-request-host/pull-request-host.js'
import { PullRequestHostUnavailableError } from '../review-plan-errors.js'
import { ReviewPlanPullRequestReader } from '../review-plan-pull-request-reader.js'

const pr = (ticket: string): OpenPullRequest => ({
  ticket,
  number: 1,
  url: `https://example.test/${ticket}`,
  headRefName: `feat/${ticket}`,
  baseRefName: 'main',
  title: ticket,
})

const hostWith = (defaultBranch: string, ticketIds: string[]): PullRequestHost =>
  ({
    defaultBranch: vi.fn(async () => defaultBranch),
    listOpenPullRequestsForTickets: vi.fn(async (requested: readonly string[]) => ticketIds.filter((id) => requested.includes(id)).map(pr)),
  }) as unknown as PullRequestHost

const failingHost = (message: string, delayMs: number): PullRequestHost =>
  ({
    defaultBranch: vi.fn(async () => 'main'),
    listOpenPullRequestsForTickets: vi.fn(() => new Promise<OpenPullRequest[]>((_, reject) => setTimeout(() => reject(new Error(message)), delayMs))),
  }) as unknown as PullRequestHost

const ticket = (id: string, repository: string | null = null) => ({ id, repository })

describe('ReviewPlanPullRequestReader', () => {
  it('reads the configured repository through getPrHostFor when no ticket is readable in a mixed mission', async () => {
    const host = hostWith('trunk', [])
    const getPrHost = vi.fn<() => PullRequestHost>(() => {
      throw new Error('getPrHost must not be called')
    })
    const getPrHostFor = vi.fn<(repository: string) => PullRequestHost>(() => host)
    const reader = new ReviewPlanPullRequestReader({ getPrHost, getPrHostFor, repository: 'acme/a' })

    const reads = await reader.read([ticket('U-1'), ticket('B-1', 'acme/b')], ['U-1'])

    expect(getPrHost).not.toHaveBeenCalled()
    expect(getPrHostFor).toHaveBeenCalledWith('acme/a')
    expect(reads.defaultBranch).toBe('trunk')
  })

  it('reads two repositories independently, each from its own host and default branch', async () => {
    const a = hostWith('main', ['A-1'])
    const b = hostWith('trunk', ['B-1'])
    const hosts: Record<string, PullRequestHost> = { 'acme/a': a, 'acme/b': b }
    const reader = new ReviewPlanPullRequestReader({ getPrHostFor: (repository) => hosts[repository] as PullRequestHost, repository: 'acme/a' })

    const reads = await reader.read([ticket('A-1', 'acme/a'), ticket('B-1', 'acme/b')], ['A-1', 'B-1'])

    expect(a.listOpenPullRequestsForTickets).toHaveBeenCalledWith(['A-1'])
    expect(b.listOpenPullRequestsForTickets).toHaveBeenCalledWith(['B-1'])
    expect(reads.defaultBranch).toBe('main')
    expect(reads.defaultBranchByTicket).toEqual({ 'A-1': 'main', 'B-1': 'trunk' })
    expect(reads.pullRequests.map((read) => read.ticket)).toEqual(['A-1', 'B-1'])
    expect(reads.warnings).toEqual([])
  })

  it('groups repositories case-insensitively and folds the configured repository into one read', async () => {
    const host = hostWith('main', ['A-1', 'A-2', 'A-3'])
    const getPrHostFor = vi.fn<(repository: string) => PullRequestHost>(() => host)
    const reader = new ReviewPlanPullRequestReader({ getPrHostFor, repository: 'acme/api' })

    await reader.read([ticket('A-1', 'Acme/API'), ticket('A-2', 'acme/api'), ticket('A-3')], ['A-1', 'A-2', 'A-3'])

    expect(getPrHostFor.mock.calls).toEqual([['acme/api']])
    expect(host.listOpenPullRequestsForTickets).toHaveBeenCalledTimes(1)
    expect(host.listOpenPullRequestsForTickets).toHaveBeenCalledWith(['A-1', 'A-2', 'A-3'])
  })

  it('leaves an unset ticket out with a warning when another ticket names a different repository', async () => {
    const b = hostWith('trunk', ['B-1', 'U-1'])
    const reader = new ReviewPlanPullRequestReader({ getPrHostFor: () => b, repository: 'acme/a' })

    const reads = await reader.read([ticket('U-1'), ticket('B-1', 'acme/b')], ['U-1', 'B-1'])

    expect(b.listOpenPullRequestsForTickets).toHaveBeenCalledWith(['B-1'])
    expect(reads.warnings).toEqual([expect.stringMatching(/U-1.*repository is unset/)])
  })

  it('reads the configured group through the host for the config repo and never through getPrHost', async () => {
    const forConfigRepo = hostWith('main', ['U-1'])
    const getPrHost = vi.fn(() => {
      throw new Error('the launch host must not be read')
    })
    const getPrHostFor = vi.fn<(repository: string) => PullRequestHost>(() => forConfigRepo)
    const reader = new ReviewPlanPullRequestReader({ getPrHost, getPrHostFor, repository: 'acme/a' })

    const reads = await reader.read([ticket('U-1')], ['U-1'])

    expect(getPrHost).not.toHaveBeenCalled()
    expect(getPrHostFor.mock.calls).toEqual([['acme/a']])
    expect(reads.defaultBranch).toBe('main')
    expect(reads.pullRequests.map((read) => read.ticket)).toEqual(['U-1'])
  })

  it('reads the launch host when no repo is configured', async () => {
    const launch = hostWith('main', ['U-1'])
    const getPrHostFor = vi.fn()
    const reader = new ReviewPlanPullRequestReader({ getPrHost: () => launch, getPrHostFor })

    const reads = await reader.read([ticket('U-1')], ['U-1'])

    expect(getPrHostFor).not.toHaveBeenCalled()
    expect(reads.pullRequests).toHaveLength(1)
  })

  it('warns for failing repositories in group order, after unset-ticket warnings, whichever rejects first', async () => {
    const first = failingHost('first down', 40)
    const second = failingHost('second down', 1)
    const hosts: Record<string, PullRequestHost> = { 'acme/a': hostWith('main', ['A-1']), 'acme/b': first, 'acme/c': second }
    const reader = new ReviewPlanPullRequestReader({ getPrHostFor: (repository) => hosts[repository] as PullRequestHost, repository: 'acme/a' })
    const tickets = [ticket('U-1'), ticket('A-1', 'acme/a'), ticket('B-1', 'acme/b'), ticket('C-1', 'acme/c')]

    for (let run = 0; run < 3; run += 1) {
      const reads = await reader.read(tickets, ['U-1', 'A-1', 'B-1', 'C-1'])

      expect(reads.warnings).toEqual([
        expect.stringMatching(/^U-1:/),
        'pull requests of acme/b could not be read; its tickets are planned as having no open pull request: first down',
        'pull requests of acme/c could not be read; its tickets are planned as having no open pull request: second down',
      ])
    }
  })

  it('rejects with PullRequestHostUnavailableError naming both repositories in group order when every read fails', async () => {
    const hosts: Record<string, PullRequestHost> = { 'acme/a': failingHost('a down', 30), 'acme/b': failingHost('b down', 1) }
    const reader = new ReviewPlanPullRequestReader({ getPrHostFor: (repository) => hosts[repository] as PullRequestHost, repository: 'acme/a' })

    const failure = reader.read([ticket('A-1', 'acme/a'), ticket('B-1', 'acme/b')], ['A-1', 'B-1'])

    await expect(failure).rejects.toBeInstanceOf(PullRequestHostUnavailableError)
    await expect(failure).rejects.toThrow(/acme\/a.*a down.*acme\/b.*b down/)
  })

  it('rejects with PullRequestHostUnavailableError for a single repository with no host', async () => {
    const reader = new ReviewPlanPullRequestReader({})

    await expect(reader.read([ticket('A-1')], ['A-1'])).rejects.toBeInstanceOf(PullRequestHostUnavailableError)
  })
})
