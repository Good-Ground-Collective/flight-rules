import { missionAgentActions, type MissionItem, type MissionStatus } from './mission-status.schema.js'

type NextItemsSource = Pick<MissionStatus, 'mergeable' | 'inFlight' | 'startable' | 'run'>

const agentActions = new Set<string>(missionAgentActions)

/**
 * The items an agent can move now, in the order mergeable, in-flight, then startable. It leaves out
 * a ticket outside the go-ahead's subset and a settled item that still holds. `next` and the mission
 * Stop hook both read this, so they always agree.
 */
export class MissionNextItemSelector {
  select(source: NextItemsSource): MissionItem[] {
    const held = new Set((source.run?.settled ?? []).filter((entry) => entry.holds).map((entry) => entry.ticket))
    const subset = source.run?.goAhead.subset
    const inSubset = subset === null || subset === undefined ? () => true : (id: string) => subset.includes(id)
    return [...source.mergeable, ...source.inFlight, ...source.startable].filter(
      (item) => agentActions.has(item.action) && !held.has(item.ticket.id) && inSubset(item.ticket.id),
    )
  }
}
