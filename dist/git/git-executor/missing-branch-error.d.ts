/** A branch to check out exists neither locally nor on `origin`. */
export declare class MissingBranchError extends Error {
    name: string;
    constructor(branch: string);
}
