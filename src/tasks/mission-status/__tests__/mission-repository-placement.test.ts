import { describe, expect, it } from 'vitest'
import { MissionRepositoryPlacement } from '../mission-repository-placement.js'

describe('MissionRepositoryPlacement with foreign tracker issues', () => {
  it('is not mixed by a tracker repository alone', () => {
    const placement = new MissionRepositoryPlacement({ repository: 'acme/proj', tickets: [{ repository: null }, { repository: null, trackerRepository: 'other/dash' }] })
    expect(placement.mixed).toBe(false)
    expect(placement.place(null)).toBe('acme/proj')
    expect(placement.place(null, 'other/dash')).toBe('other/dash')
    expect(placement.isUnset(null, 'other/dash')).toBe(false)
  })

  it('is mixed by a stored repository naming another repo', () => {
    const placement = new MissionRepositoryPlacement({ repository: 'acme/proj', tickets: [{ repository: null }, { repository: 'other/dash' }] })
    expect(placement.mixed).toBe(true)
    expect(placement.isUnset(null)).toBe(true)
  })
})
