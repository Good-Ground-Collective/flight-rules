/** Base of every GitHub App error. No message may carry a token, a JWT or key contents. */
export declare class GitHubAppError extends Error {
    name: string;
}
export declare class KeyFileModeError extends GitHubAppError {
    name: string;
    readonly path: string;
    constructor(props: {
        path: string;
        reason: string;
    });
}
export declare class KeyFileMissingError extends GitHubAppError {
    name: string;
    readonly path: string;
    constructor(path: string);
}
export declare class AppNotInstalledError extends GitHubAppError {
    name: string;
    constructor(repo: string);
}
export declare class TokenMintError extends GitHubAppError {
    name: string;
    readonly status: number | undefined;
    constructor(props: {
        repo: string;
        status: number | undefined;
        cause?: unknown;
    });
}
export declare class MissingAppSlugError extends GitHubAppError {
    name: string;
    constructor();
}
export declare class UnusableTokenFileError extends GitHubAppError {
    name: string;
    constructor(reason: string);
}
export declare class TokenFileModeError extends GitHubAppError {
    name: string;
    constructor(mode: number);
}
export declare class IncompleteAppConfigError extends GitHubAppError {
    name: string;
    constructor(missing: readonly string[]);
}
export declare class InvalidRepositoryError extends GitHubAppError {
    name: string;
    constructor(props: {
        repo: string;
        reason: string;
    });
}
