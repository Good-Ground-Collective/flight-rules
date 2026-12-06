/** The pull request number is not in the repository, so there are no signals to read. */
export declare class PullRequestNotFoundError extends Error {
    name: string;
    constructor(props: {
        number: number;
        repo: string;
    });
}
/** gh accepted the merge call but the pull request shows neither as merged, queued nor with auto-merge on. */
export declare class MergeNotConfirmedError extends Error {
    name: string;
    constructor(props: {
        number: number;
        state: string;
    });
}
