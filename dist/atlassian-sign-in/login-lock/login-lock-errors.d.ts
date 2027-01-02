/** Raised when another process held the lock for as long as the caller would wait. */
export declare class LoginLockBusyError extends Error {
    name: string;
    constructor(props: {
        path: string;
        waitMs: number;
    });
}
/** Raised when the lock cannot be made or looked at, so a change to the login could not be saved either. */
export declare class LoginLockUnavailableError extends Error {
    name: string;
    constructor(props: {
        path: string;
        code: string;
    });
}
