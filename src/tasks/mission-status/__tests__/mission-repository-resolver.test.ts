import { describe, expect, it } from 'vitest'
import type { CloneLocator } from '../../../git/clone-locator/clone-locator.js'
import { MissionRepositoryResolver, type MissionScopeTicket } from '../mission-repository-resolver.js'

const ticket = (id: string, extra: Partial<MissionScopeTicket> = {}): MissionScopeTicket => ({
  id,
  title: id,
  status: 'todo',
  epicId: 'e',
  repository: null,
  blockedBy: [],
  statusLabels: [],
  ...extra,
})

const resolver = () =>
  new MissionRepositoryResolver({
    repository: 'acme/proj',
    cwd: '/launch',
    getOriginRepository: async () => 'github.com/acme/proj',
    getCloneLocator: () => ({ locate: async (repository: string) => ({ repository, status: 'found', paths: [`/clones/${repository}`] }) }) as unknown as CloneLocator,
  })

describe('MissionRepositoryResolver with foreign tracker issues', () => {
  it('places a local ticket in the configured repository and a foreign issue in its own, with no unset problem', async () => {
    const tickets = [ticket('1'), ticket('other/dash#7', { trackerRepository: 'other/dash' })]

    const resolved = await resolver().resolve(tickets, () => true)

    expect(resolved.tickets.map((t) => [t.id, t.resolvedRepository, t.repositoryProblem])).toEqual([
      ['1', 'acme/proj', null],
      ['other/dash#7', 'other/dash', null],
    ])
  })

  it('still treats a stored repository naming another repo as mixed and leaves a local ticket unset', async () => {
    const resolved = await resolver().resolve([ticket('1'), ticket('2', { repository: 'other/dash' })], () => true)

    expect(resolved.tickets.map((t) => [t.id, t.resolvedRepository, t.repositoryProblem])).toEqual([
      ['1', null, 'unset'],
      ['2', 'other/dash', null],
    ])
  })
})
