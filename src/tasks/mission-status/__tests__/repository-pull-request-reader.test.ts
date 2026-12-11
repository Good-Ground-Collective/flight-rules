import { describe, expect, it } from 'vitest'
import type { MergePolicySource } from '../../../pr/merge-policy/repository-merge-policy-source.js'
import { RepositoryPullRequestReader } from '../repository-pull-request-reader.js'

describe('RepositoryPullRequestReader without a host', () => {
  it('reports the signals as unconfigured and says no pull request host is configured', async () => {
    const reader = new RepositoryPullRequestReader({ getMergePolicySource: () => ({}) as MergePolicySource })

    const readout = await reader.read({ repository: null, clonePath: '/launch', ticketIds: ['1'] })

    expect(readout.state).toBe('unconfigured')
    expect(readout.warnings).toEqual(['PR signals were unavailable: no pull request host is configured'])
  })
})
