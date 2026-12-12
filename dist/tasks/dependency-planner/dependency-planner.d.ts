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
}
