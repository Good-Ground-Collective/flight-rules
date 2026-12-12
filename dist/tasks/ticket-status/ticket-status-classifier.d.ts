import { z } from 'zod';
export type TicketStatusClass = 'todo' | 'in-progress' | 'in-review' | 'done';
/** Where a ticket sits on the board, finer than its class: verification is merged work that the build lane counts as done. */
export type TicketLifecycleStage = 'todo' | 'in-progress' | 'in-review' | 'verification' | 'done';
declare const propsSchema: z.ZodDefault<z.ZodObject<{
    inProgressStatus: z.ZodOptional<z.ZodString>;
    inReviewStatus: z.ZodOptional<z.ZodString>;
    verificationStatus: z.ZodOptional<z.ZodString>;
    doneStatus: z.ZodOptional<z.ZodString>;
}, z.core.$strip>>;
export type TicketStatusClassifierProps = z.input<typeof propsSchema>;
/**
 * The one tracker-neutral answer to "where is this ticket": every tracker status
 * string maps to todo, in-progress, in-review or done. Tracker statuses are
 * display names on some trackers, so "In Review" and "in-review" must match.
 * A verification status counts as done: the PR merged and the build lane is finished with it.
 * Configured names count only where a caller passes them in: missions, dependency plans and
 * ticket moves do; epic-boundary checks and GitHub epic progress use the built-in names alone.
 */
export declare class TicketStatusClassifier {
    private readonly inProgress;
    private readonly inReview;
    private readonly verification;
    private readonly done;
    constructor(props?: TicketStatusClassifierProps);
    normalize(status: string): string;
    stage(status: string): TicketLifecycleStage;
    /** Whether the status is one this classifier knows, rather than an unfamiliar one it files under todo. */
    isRecognized(status: string): boolean;
    classify(status: string): TicketStatusClass;
    isDone(status: string): boolean;
    isOpen(status: string): boolean;
}
export {};
