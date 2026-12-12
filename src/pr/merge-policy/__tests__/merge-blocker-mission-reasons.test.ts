import { missionReasonCodes } from '@good-ground-collective/agentic-communication-standards'
import { describe, expect, it } from 'vitest'
import { MergeBlockerCodeSchema } from '../merge-policy.schema.js'

describe('merge blocker codes as mission reasons', () => {
  it('every merge blocker code is a mission reason code in the standards', () => {
    const known = new Set<string>(missionReasonCodes)
    const unknown = MergeBlockerCodeSchema.options.filter((code) => !known.has(code))
    expect(unknown).toEqual([])
  })
})
