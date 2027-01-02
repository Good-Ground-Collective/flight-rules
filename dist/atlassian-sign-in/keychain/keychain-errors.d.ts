import type { KeychainToolName } from "./keychain-tool/keychain-tool.js";
/** Raised when the keychain has not answered in time, as when a prompt is waiting for the person. */
export declare class KeychainTimeoutError extends Error {
    name: string;
    constructor(props: {
        timeoutMs: number;
    });
}
/** Raised when the keychain would have to ask the person and may not, as in a background session. */
export declare class KeychainLockedError extends Error {
    name: string;
    constructor();
}
/** Raised when access to the keychain is denied. */
export declare class KeychainRefusedError extends Error {
    name: string;
    constructor();
}
/** Raised when the keychain's tool cannot be run or fails in another way. */
export declare class KeychainCommandError extends Error {
    name: string;
    constructor(props: {
        tool: KeychainToolName;
    } & ({
        status: number | null;
    } | {
        code: string;
    }));
}
/** Raised when a saved entry does not read back as it was given. */
export declare class KeychainNotSavedError extends Error {
    name: string;
    constructor();
}
/** Raised when an entry holds something other than a verifier. */
export declare class DamagedKeychainEntryError extends Error {
    name: string;
    constructor();
}
/** Raised before anything is run when an id or a verifier could not safely be handed to the keychain. */
export declare class InvalidKeychainValueError extends Error {
    name: string;
    constructor(props: {
        value: "id" | "verifier";
    });
}
