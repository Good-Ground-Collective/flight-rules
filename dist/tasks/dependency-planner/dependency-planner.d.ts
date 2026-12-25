import { type TicketStatusClassifierProps } from '../ticket-status/ticket-status-classifier.js';
export interface PlannerTicket {
    id: string;
    status: string;
    blockedBy: string[];
    repository?: string | null;
    /** Set by initiative plans, so a caller can work one epic at a time. */
    epicId?: string;
}
export type PlannedTicket = PlannerTicket & {
    repository: string | null;
};
export interface DependencyPlan {
    waves: PlannedTicket[][];
    cycles: string[];
}
export declare class DependencyPlannerService {
    private readonly statuses;
    /** Takes the configured status names, so a custom verification status unblocks dependents. */
    constructor(props?: TicketStatusClassifierProps);
    plan(tickets: PlannerTicket[]): DependencyPlan;
    /**
     * The wave each ticket was planned in, over the whole graph with finished tickets counted like open ones.
     * A ticket in or behind a dependency cycle is one past the last wave. No wave exceeds `missionWaveLimit`.
     */
    plannedWaves(tickets: PlannerTicket[]): Map<string, number>;
    /** Waves of the given tickets, ignoring blockers outside them; a ticket in or behind a cycle gets none. */
    private schedule;
}
