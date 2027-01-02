import { type FileLoginLockProps } from "./file-login-lock.schema.js";
import type { LoginLock, LoginLockRequest } from "./login-lock.js";
/**
 * A lock file beside the login, holding its holder's random token, that stays held across
 * `await`s. The holder refreshes it, and a waiter breaks one that has stopped changing, under a
 * short-lived guard file named for the lock being broken. Process ids play no part, because
 * containers can share a home folder.
 */
export declare class FileLoginLock implements LoginLock {
    private readonly path;
    private readonly refreshMs;
    private readonly confirmMs;
    private readonly staleMs;
    private readonly pollMs;
    constructor(props: FileLoginLockProps);
    exclusive<T>(request: LoginLockRequest<T>): Promise<T>;
    private watch;
    /** One try at the lock, clearing away what dead processes left. */
    private claim;
    /**
     * Breaks an abandoned lock under a guard named for the lock as it was seen. A dead breaker's
     * guard is not cleared to be made again, which two waiters could do over each other: the next
     * breaker makes the guard with the next number. The dead ones are removed only by the breaker
     * that removed the lock, and a waiter that makes one anew after that finds another lock.
     *
     * The guards are looked at while the lock is still being watched, so that a dead guard and a
     * dead lock are waited out together.
     */
    private breakIfAbandoned;
    private holds;
    /** A failed refresh is dropped: at worst the lock is taken over, which `stillHeld` then reports. */
    private refresh;
    /** Removes only a file holding this token. A failure is dropped so that it hides no result of the action. */
    private release;
}
