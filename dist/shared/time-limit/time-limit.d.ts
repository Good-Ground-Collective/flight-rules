/** How long one piece of work is waited for. */
export interface TimeLimit {
    /**
     * Settles as the task does, or rejects with a `TimeoutError` once the limit
     * passes. The task's signal is aborted then; a task that ignores it keeps running.
     */
    run<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T>;
}
