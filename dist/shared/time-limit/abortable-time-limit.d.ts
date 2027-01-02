import { type TimeLimitProps } from "./time-limit-props.schema.js";
import type { TimeLimit } from "./time-limit.js";
/** Races the task against a timer that aborts the task's signal, and clears the timer either way. */
export declare class AbortableTimeLimit implements TimeLimit {
    private readonly timeoutMs;
    private readonly expiryMessage;
    constructor(props: TimeLimitProps);
    run<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T>;
}
