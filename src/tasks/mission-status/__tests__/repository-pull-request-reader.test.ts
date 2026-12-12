import { describe, expect, it } from 'vitest'
import type { MergePolicySource } from '../../../pr/merge-policy/repository-merge-policy-source.js'
import type { PullRequestHost } from '../../../pr/pull-request-host/pull-request-host.js'
import { MergePolicySchema } from '../../../pr/merge-policy/merge-policy.schema.js'
import { RepositoryPullRequestReader } from '../repository-pull-request-reader.js'

describe('RepositoryPullRequestReader without a host', () => {
  it('reports the signals as unconfigured and says no pull request host is configured', async () => {
    const reader = new RepositoryPullRequestReader({ getMergePolicySource: () => ({}) as MergePolicySource })

    const readout = await reader.read({ repository: null, clonePath: '/launch', ticketIds: ['1'] })

    expect(readout.state).toBe('unconfigured')
    expect(readout.warnings).toEqual(['PR signals were unavailable: no pull request host is configured'])
  })
})

describe('RepositoryPullRequestReader with qualified ticket ids', () => {
  const read = async (ticketIds: string[]) => {
    const asked: string[][] = []
    const host = {
      defaultBranch: async () => 'main',
      pullRequestSignalsForTickets: async (ids: string[]) => {
        asked.push(ids)
        return ids.map((ticket) => ({ ticket, number: 9, state: 'merged' }))
      },
    } as unknown as PullRequestHost
    const source = {
      read: async () => ({ policy: MergePolicySchema.parse({ v: 1 }), warning: null }),
      originRepository: async () => 'acme/web',
    } as unknown as MergePolicySource
    const reader = new RepositoryPullRequestReader({ getPrHostFor: () => host, getMergePolicySource: () => source })
    const readout = await reader.read({ repository: 'acme/web', clonePath: '/clones/acme/web', ticketIds })
    return { asked, readout }
  }

  it('hands the ids to the host unchanged and keeps each pull request under the id it was matched for', async () => {
    const { asked, readout } = await read(['Acme/Web#7', '7', '3'])
    expect(asked).toEqual([['Acme/Web#7', '7', '3']])
    expect(readout.prs.map((pr) => [pr.ticket, pr.repository])).toEqual([
      ['Acme/Web#7', 'acme/web'],
      ['7', 'acme/web'],
      ['3', 'acme/web'],
    ])
  })
})
