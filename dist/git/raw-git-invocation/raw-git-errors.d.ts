/** A message file named on a raw git command line could not be read. */
export declare class RawGitMessageFileError extends Error {
    name: string;
    readonly messageFile: string;
    constructor(props: {
        messageFile: string;
        cause?: unknown;
    });
}
/** A raw git command line would commit an empty message once Claude attribution is removed. */
export declare class RawGitEmptyMessageError extends Error {
    name: string;
    constructor();
}
/** A raw git command line asked for the message on standard input more than once. */
export declare class RawGitStdinReusedError extends Error {
    name: string;
    constructor();
}
