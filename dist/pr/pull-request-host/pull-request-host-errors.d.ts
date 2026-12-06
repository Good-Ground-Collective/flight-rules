/** The pull request number is not in the repository, so there are no signals to read. */
export declare class PullRequestNotFoundError extends Error {
    name: string;
    constructor(props: {
        number: number;
        repo: string;
    });
}
