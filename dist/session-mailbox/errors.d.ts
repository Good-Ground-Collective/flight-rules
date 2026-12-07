/** An error that ends the process with a specific exit code after any output has been printed. */
export declare class ExitCodeError extends Error {
    name: string;
    readonly exitCode: number;
    constructor(props: {
        exitCode: number;
        message?: string;
    });
}
export declare class AskUsageError extends ExitCodeError {
    name: string;
    constructor(message: string);
}
export declare class CommentsUsageError extends ExitCodeError {
    name: string;
    constructor(message: string);
}
export declare class ShowUsageError extends ExitCodeError {
    name: string;
    constructor(message: string);
}
export declare class ArtifactIndexError extends ExitCodeError {
    name: string;
    constructor(message: string);
}
