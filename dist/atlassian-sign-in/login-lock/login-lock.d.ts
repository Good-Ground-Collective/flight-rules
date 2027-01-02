/** What the holder of the login lock can ask about it. */
export interface HeldLoginLock {
    /** False once another process has taken the lock over, as it can from a holder that was suspended. */
    stillHeld(): boolean;
}
export interface LoginLockRequest<T> {
    /** How long to wait while another holds the lock. */
    waitMs: number;
    /** Runs while the lock is held; the lock is released when it settles. */
    action: (lock: HeldLoginLock) => Promise<T>;
    /**
     * Asked each time the lock is found taken. A value ends the wait and is the result, without the
     * action. It has to answer quickly: a lock is broken only while the tries at it stay close together.
     */
    whileBusy?: () => Promise<T | undefined>;
}
/** Lets one process at a time change the saved login. */
export interface LoginLock {
    exclusive<T>(request: LoginLockRequest<T>): Promise<T>;
}
