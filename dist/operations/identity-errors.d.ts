/** `whoami` could not read the login the command is running as. */
export declare class WhoamiLoginUnreadableError extends Error {
    name: string;
    constructor(props: {
        reason: string;
        cause?: unknown;
    });
}
