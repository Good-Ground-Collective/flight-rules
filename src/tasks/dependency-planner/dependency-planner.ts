import { missionWaveLimit } from '@good-ground-collective/agentic-communication-standards'
import { TicketStatusClassifier, type TicketStatusClassifierProps } from '../ticket-status/ticket-status-classifier.js'

export interface PlannerTicket {
  id: string
  status: string
  blockedBy: string[]
  repository?: string | null
  /** Set by initiative plans, so a caller can work one epic at a time. */
  epicId?: string
}

export type PlannedTicket = PlannerTicket & { repository: string | null }

export interface DependencyPlan {
  waves: PlannedTicket[][]
  cycles: string[]
}

export class DependencyPlannerService {
  private readonly statuses: TicketStatusClassifier

  /** Takes the configured status names, so a custom verification status unblocks dependents. */
  constructor(props: TicketStatusClassifierProps = {}) {
    this.statuses = new TicketStatusClassifier(props)
  }

  plan(tickets: PlannerTicket[]): DependencyPlan {
    const openTickets = tickets.filter((t) => this.statuses.isOpen(t.status))
    const waveOf = this.schedule(openTickets)

    const scheduled = openTickets.filter((t) => waveOf.has(t.id))
    const cycles = openTickets.filter((t) => !waveOf.has(t.id)).map((t) => t.id)

    const maxWave = scheduled.reduce((max, t) => Math.max(max, waveOf.get(t.id) ?? 0), -1)
    const waves = Array.from({ length: maxWave + 1 }, (_, i) =>
      scheduled.filter((t) => waveOf.get(t.id) === i).map((t) => ({ ...t, repository: t.repository ?? null })),
    )

    return { waves, cycles }
  }

  /**
   * The wave each ticket was planned in, over the whole graph with finished tickets counted like open ones.
   * A ticket in or behind a dependency cycle is one past the last wave. No wave exceeds `missionWaveLimit`.
   */
  plannedWaves(tickets: PlannerTicket[]): Map<string, number> {
    const waveOf = this.schedule(tickets)
    const cycleWave = [...waveOf.values()].reduce((max, wave) => Math.max(max, wave), -1) + 1
    return new Map(tickets.map((t) => [t.id, Math.min(waveOf.get(t.id) ?? cycleWave, missionWaveLimit)]))
  }

  /** Waves of the given tickets, ignoring blockers outside them; a ticket in or behind a cycle gets none. */
  private schedule(tickets: PlannerTicket[]): Map<string, number> {
    const byId = new Map(tickets.map((t) => [t.id, t]))
    const waveOf = new Map<string, number>()
    const failed = new Set<string>()
    const visiting = new Set<string>()

    const computeWave = (id: string): number | null => {
      if (failed.has(id)) return null
      if (waveOf.has(id)) return waveOf.get(id) ?? null
      const ticket = byId.get(id)
      if (ticket === undefined) return -1
      if (visiting.has(id)) return null
      visiting.add(id)
      const blockerWaves = ticket.blockedBy.map(computeWave)
      visiting.delete(id)
      if (blockerWaves.some((w) => w === null)) {
        failed.add(id)
        return null
      }
      const wave = Math.max(-1, ...blockerWaves.filter((w): w is number => w !== null)) + 1
      waveOf.set(id, wave)
      return wave
    }

    tickets.forEach((t) => computeWave(t.id))
    return waveOf
  }
}
