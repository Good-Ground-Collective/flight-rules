import { z } from 'zod';
export type TicketStatusClass = 'todo' | 'in-progress' | 'in-review' | 'done';
declare const propsSchema: z.ZodDefault<z.ZodObject<{
    inProgressStatus: z.ZodOptional<z.ZodString>;
    inReviewStatus: z.ZodOptional<z.ZodString>;
}, z.core.$strip>>;
export type TicketStatusClassifierProps = z.input<typeof propsSchema>;
/**
 * The one tracker-neutral answer to "where is this ticket": every tracker status
 * string maps to todo, in-progress, in-review or done. Tracker statuses are
 * display names on some trackers, so "In Review" and "in-review" must match.
 */
export declare class TicketStatusClassifier {
    private readonly inProgress;
    private readonly inReview;
    constructor(props?: TicketStatusClassifierProps);
    normalize(status: string): string;
    classify(status: string): TicketStatusClass;
    isDone(status: string): boolean;
    isOpen(status: string): boolean;
}
export {};
