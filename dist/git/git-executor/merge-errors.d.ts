/** A merge stopped on conflicts, or `--continue` was asked for while paths are still unresolved. */
export declare class MergeConflictError extends Error {
    name: string;
}
/** `--continue` was asked for but no merge is waiting to be finished. */
export declare class NoMergeInProgressError extends Error {
    name: string;
    constructor();
}
/** A merge was asked for while HEAD points at a commit rather than a branch. */
export declare class DetachedHeadMergeError extends Error {
    name: string;
    constructor();
}
