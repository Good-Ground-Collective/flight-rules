import { missionAgentActions, type MissionItem, type MissionSnapshot } from '@good-ground-collective/agentic-communication-standards'

type NextItemsSource = Pick<MissionSnapshot, 'mergeable' | 'inFlight' | 'startable'>

const agentActions = new Set<string>(missionAgentActions)

/**
 * The items an agent can move now, in the order mergeable, in-flight, then startable. It leaves out
 * every item with an `excludedBy`: a ticket outside the go-ahead's subset or a settled item that still
 * holds. `next` and the mission Stop hook both read this, so they always agree.
 */
export class MissionNextItemSelector {
  select(source: NextItemsSource): MissionItem[] {
    return [...source.mergeable, ...source.inFlight, ...source.startable].filter((item) => agentActions.has(item.action) && (item.excludedBy ?? null) === null)
  }
}
