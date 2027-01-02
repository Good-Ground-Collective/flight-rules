/** Raised when there is no token to use: the gh login is missing, or must not be asked for. */
export declare class GitHubLoginUnavailableError extends Error {
    name: string;
    constructor(props: {
        reason: string;
    });
}
