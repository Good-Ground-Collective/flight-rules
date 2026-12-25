import { describe, it, expect } from 'vitest'
import { DependencyPlannerService } from '../dependency-planner.js'
import type { PlannerTicket } from '../dependency-planner.js'
import { missionWaveLimit } from '@good-ground-collective/agentic-communication-standards'

const planner = new DependencyPlannerService()

const t = (id: string, blockedBy: string[] = [], status = 'open'): PlannerTicket => ({
  id,
  status,
  blockedBy,
})

const ids = (wave: PlannerTicket[]): string[] => wave.map((x) => x.id)

describe('DependencyPlannerService.plan', () => {
  it('puts all unblocked open tickets in wave 0', () => {
    const plan = planner.plan([t('1'), t('2'), t('3')])
    expect(plan.waves.map(ids)).toEqual([['1', '2', '3']])
    expect(plan.cycles).toEqual([])
  })

  it('plans tickets that omit repository', () => {
    const plan = planner.plan([{ id: '1', status: 'open', blockedBy: [] }])
    expect(plan.waves.map(ids)).toEqual([['1']])
    expect(plan.waves[0]?.[0]?.repository).toBeNull()
  })

  it('treats a configured verification status as done, so its dependents start', () => {
    const plan = new DependencyPlannerService({ verificationStatus: 'Ready for QA' }).plan([t('1', [], 'Ready for QA'), t('2', ['1'])])
    expect(plan.waves.map(ids)).toEqual([['2']])
  })

  it('orders a linear chain into successive waves', () => {
    // 3 blocked by 2, 2 blocked by 1
    const plan = planner.plan([t('1'), t('2', ['1']), t('3', ['2'])])
    expect(plan.waves.map(ids)).toEqual([['1'], ['2'], ['3']])
  })

  it('treats a closed blocker as satisfied', () => {
    const plan = planner.plan([t('1', [], 'closed'), t('2', ['1'])])
    expect(plan.waves.map(ids)).toEqual([['2']])
    expect(plan.cycles).toEqual([])
  })

  it.each(['Done', 'resolved', 'Completed'])('lets a dependent of a %s blocker into wave 0', (status) => {
    const plan = planner.plan([t('1', [], status), t('2', ['1'])])
    expect(plan.waves.map(ids)).toEqual([['2']])
  })

  it('keeps a blocker in review open', () => {
    const plan = planner.plan([t('1', [], 'In Review'), t('2', ['1'])])
    expect(plan.waves.map(ids)).toEqual([['1'], ['2']])
  })

  it('treats an out-of-epic blocker as satisfied', () => {
    const plan = planner.plan([t('2', ['999'])])
    expect(plan.waves.map(ids)).toEqual([['2']])
  })

  it('excludes closed tickets from waves', () => {
    const plan = planner.plan([t('1', [], 'closed'), t('2')])
    expect(plan.waves.map(ids)).toEqual([['2']])
  })

  it('reports unschedulable tickets when a cycle exists', () => {
    // 1 blocked by 2, 2 blocked by 1
    const plan = planner.plan([t('1', ['2']), t('2', ['1'])])
    expect(plan.waves).toEqual([])
    expect(plan.cycles).toEqual(['1', '2'])
  })

  it('schedules acyclic tickets and reports only the stuck ones', () => {
    // 1 ok; 2<->3 cycle
    const plan = planner.plan([t('1'), t('2', ['3']), t('3', ['2'])])
    expect(plan.waves.map(ids)).toEqual([['1']])
    expect(plan.cycles).toEqual(['2', '3'])
  })
})

describe('DependencyPlannerService.plannedWaves', () => {
  const waves = (tickets: PlannerTicket[]) => Object.fromEntries(planner.plannedWaves(tickets))

  it('keeps finished tickets in their original waves', () => {
    const tickets = [t('1', [], 'closed'), t('2', ['1'], 'closed'), t('3', ['2']), t('4')]
    expect(waves(tickets)).toEqual({ '1': 0, '2': 1, '3': 2, '4': 0 })
  })

  it('puts a ticket one past its highest blocker', () => {
    expect(waves([t('1'), t('2', ['1']), t('3', ['1', '2'], 'closed')])).toEqual({ '1': 0, '2': 1, '3': 2 })
  })

  it('ignores blockers outside the scope', () => {
    expect(waves([t('2', ['999'], 'closed')])).toEqual({ '2': 0 })
  })

  it('puts tickets in or behind a cycle one past the last wave, finished ones included', () => {
    const tickets = [t('1'), t('2', ['1']), t('3', ['4'], 'closed'), t('4', ['3']), t('5', ['4'])]
    expect(waves(tickets)).toEqual({ '1': 0, '2': 1, '3': 2, '4': 2, '5': 2 })
  })

  it('caps every wave at the mission wave limit', () => {
    const chain = Array.from({ length: missionWaveLimit + 3 }, (_, i) => t(String(i), i === 0 ? [] : [String(i - 1)]))
    const planned = planner.plannedWaves([...chain, t('a', ['b']), t('b', ['a'])])
    expect(planned.get(String(missionWaveLimit + 2))).toBe(missionWaveLimit)
    expect(planned.get('a')).toBe(missionWaveLimit)
  })
})
