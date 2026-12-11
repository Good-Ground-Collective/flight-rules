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
/** The head commit has no reviewer check that ran in a GitHub Actions run, so there is no run to re-run. */
export declare class ReviewerRunNotFoundError extends Error {
    name: string;
    constructor(props: {
        number: number;
        headSha: string;
        reason: string;
    });
}
/** Differently named reviewer checks on the head commit belong to different workflow runs, so none can be picked safely. */
export declare class ReviewerRunAmbiguousError extends Error {
    name: string;
    constructor(props: {
        number: number;
        headSha: string;
        runIds: readonly number[];
    });
}
