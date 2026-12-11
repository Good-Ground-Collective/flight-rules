import { z } from 'zod';
import type { TaskTracker } from '../task-tracker/task-tracker.js';
import type { TicketAdvanceResult, TicketLifecycleEvent } from './ticket-lifecycle.schema.js';
declare const propsSchema: z.ZodObject<{
    tracker: z.ZodCustom<Pick<TaskTracker, "getTicketStatus" | "transitionTicket" | "listTransitions">, Pick<TaskTracker, "getTicketStatus" | "transitionTicket" | "listTransitions">>;
    inProgressStatus: z.ZodOptional<z.ZodString>;
    inReviewStatus: z.ZodOptional<z.ZodString>;
    verificationStatus: z.ZodOptional<z.ZodString>;
    doneStatus: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type TrackerTicketLifecycleAdvancerProps = z.input<typeof propsSchema>;
/** Moves a ticket forward on a lifecycle event and reports what happened; never throws for tracker failures. */
export interface TicketLifecycleAdvancer {
    advance(id: string, event: TicketLifecycleEvent): Promise<TicketAdvanceResult>;
}
/**
 * Moves a ticket forward to where a lifecycle event says it belongs, never backward.
 * It re-reads the status before every move, refuses to move from a status it does not
 * recognize, and re-checks it just before writing, which narrows but does not close the window for
 * two events racing on one ticket. It jumps straight to the target when the workflow offers it, and otherwise steps
 * through the configured statuses in between. A merge never moves a ticket out of
 * verification. Tracker failures come back as a `failed` result rather than an exception,
 * so the command that raised the event still succeeds.
 */
export declare class TrackerTicketLifecycleAdvancer implements TicketLifecycleAdvancer {
    private readonly props;
    private readonly statuses;
    constructor(props: TrackerTicketLifecycleAdvancerProps);
    advance(id: string, event: TicketLifecycleEvent): Promise<TicketAdvanceResult>;
    /** The target when the workflow offers it, else the furthest configured status in between that it offers, else the configured target to try directly. */
    private nextStatus;
    private targetStep;
    private configKey;
    static fromConfig(tracker: TrackerTicketLifecycleAdvancerProps['tracker'], config: {
        inProgressStatus?: string | undefined;
        inReviewStatus?: string | undefined;
        verificationStatus?: string | undefined;
        doneStatus?: string | undefined;
    }): TrackerTicketLifecycleAdvancer;
    /** The failed result for an advancer that threw, so callers that guard a call build it the same way. */
    static failed(id: string, event: TicketLifecycleEvent, error: unknown): TicketAdvanceResult;
    private static describe;
}
export {};
