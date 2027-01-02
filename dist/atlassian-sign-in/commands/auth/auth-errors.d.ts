/** Raised when `--port` is not a port the browser can be sent back to. */
export declare class InvalidSignInPortError extends Error {
    name: string;
    constructor();
}
export declare class UnapprovedSiteError extends Error {
    name: string;
    constructor(props: {
        site: string;
        approved: string[];
    });
}
/** Raised when several sites were approved, nothing decides between them and there is no one to ask. */
export declare class UndecidedSiteError extends Error {
    name: string;
    constructor(props: {
        approved: string[];
    });
}
