import { describe, expect, it } from 'vitest'
import type { PullRequestHost } from '../pull-request-host.js'
import { PullRequestHostSelector } from '../pull-request-host-selector.js'

const host = (name: string) => ({ name }) as unknown as PullRequestHost

describe('PullRequestHostSelector', () => {
  it('prefers the per-repository host for a named repository', () => {
    const selector = new PullRequestHostSelector({ getPrHost: () => host('bound'), getPrHostFor: (repository) => host(repository), repository: 'acme/api' })
    expect(selector.select('acme/web')).toEqual({ name: 'acme/web' })
  })

  it('uses the bound host for an unnamed repository and for the configured one, ignoring case', () => {
    const selector = new PullRequestHostSelector({ getPrHost: () => host('bound'), repository: 'acme/api' })
    expect(selector.select(null)).toEqual({ name: 'bound' })
    expect(selector.select('ACME/API')).toEqual({ name: 'bound' })
  })

  it('has no host for another repository without a per-repository host', () => {
    const selector = new PullRequestHostSelector({ getPrHost: () => host('bound'), repository: 'acme/api' })
    expect(selector.select('acme/web')).toBeUndefined()
  })
})
