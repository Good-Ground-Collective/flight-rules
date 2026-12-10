/** A worktree was recorded or looked up outside a git repository, so there is no registry to use. */
export declare class WorktreeRegistryRepositoryError extends Error {
    name: string;
    constructor(props: {
        cwd: string;
        cause?: unknown;
    });
}
/** The registry file exists but is not a valid registry. */
export declare class WorktreeRegistryCorruptError extends Error {
    name: string;
    constructor(props: {
        file: string;
        cause?: unknown;
    });
}
/** The registry already holds as many worktrees as it keeps. */
export declare class WorktreeRegistryFullError extends Error {
    name: string;
    constructor(limit: number);
}
/** The registry lock stayed held by another process past the wait limit. */
export declare class WorktreeRegistryLockError extends Error {
    name: string;
    constructor(props: {
        lock: string;
        timeoutMs: number;
    });
}
