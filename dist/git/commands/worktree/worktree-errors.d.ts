/** `worktree` was run outside a git checkout. */
export declare class WorktreeRepositoryError extends Error {
    name: string;
}
/** `worktree remove` named a ticket the registry does not hold. */
export declare class UnknownWorktreeError extends Error {
    name: string;
    constructor(ticket: string);
}
/** `worktree remove` refused a worktree that holds work git cannot recover from the remote. */
export declare class WorktreeHasWorkError extends Error {
    name: string;
    constructor(props: {
        ticket: string;
        path: string;
        reason: string;
    });
}
/** `--mission` was not a mission scope followed by its id. */
export declare class WorktreeMissionError extends Error {
    name: string;
    constructor(values: string[]);
}
/** `worktree add` was given `--branch` together with the options that name a new branch, or neither. */
export declare class WorktreeBranchOptionsError extends Error {
    name: string;
    constructor(message: string);
}
