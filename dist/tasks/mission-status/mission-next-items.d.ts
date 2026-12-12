import { type MissionItem, type MissionSnapshot } from '@good-ground-collective/agentic-communication-standards';
type NextItemsSource = Pick<MissionSnapshot, 'mergeable' | 'inFlight' | 'startable'>;
/**
 * The items an agent can move now, in the order mergeable, in-flight, then startable. It leaves out
 * every item with an `excludedBy`: a ticket outside the go-ahead's subset or a settled item that still
 * holds. `next` and the mission Stop hook both read this, so they always agree.
 */
export declare class MissionNextItemSelector {
    select(source: NextItemsSource): MissionItem[];
}
export {};
