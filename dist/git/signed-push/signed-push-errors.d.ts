/** A signed push stopped before it could leave the remote branch in a state the owner would not expect. */
export declare class SignedPushError extends Error {
    name: string;
}
export declare class SignedPushForceRefusedError extends SignedPushError {
    name: string;
    constructor();
}
export declare class SignedPushNotFastForwardError extends SignedPushError {
    name: string;
    constructor(props: {
        branch: string;
        detail: string;
    });
}
export declare class SignedPushForeignAuthorError extends SignedPushError {
    name: string;
    constructor(props: {
        commit: string;
        author: string;
        botEmail: string;
    });
}
export declare class SignedPushBlobTooLargeError extends SignedPushError {
    name: string;
    constructor(props: {
        path: string;
        commit: string;
        bytes: number;
        limitBytes: number;
    });
}
export declare class SignedPushUnsignedError extends SignedPushError {
    name: string;
    constructor(props: {
        commit: string;
        reason: string;
    });
}
export declare class SignedPushTreeMismatchError extends SignedPushError {
    name: string;
    constructor(props: {
        commit: string;
        expected: string;
        actual: string;
    });
}
export declare class SignedPushLocalBranchMovedError extends SignedPushError {
    name: string;
    constructor(props: {
        remote: string;
        branch: string;
        pushedHead: string;
    });
}
export declare class SignedPushLocalSyncError extends SignedPushError {
    name: string;
    constructor(props: {
        remote: string;
        branch: string;
        pushedHead: string;
        cause: string;
    });
}
export declare class SignedPushApiError extends SignedPushError {
    name: string;
    readonly status: number | undefined;
    constructor(props: {
        request: string;
        status: number | undefined;
        message: string;
    });
}
