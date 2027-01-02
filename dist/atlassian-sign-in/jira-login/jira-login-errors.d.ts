/** Raised when the login file is there and the system will not let it be read. */
export declare class UnreadableJiraLoginError extends Error {
    name: string;
    constructor(props: {
        path: string;
        code: string;
    });
}
/** Raised when the login file does not hold a login. The file is left as it is. */
export declare class DamagedJiraLoginError extends Error {
    name: string;
    constructor(props: {
        path: string;
    });
}
/** Raised when a login could not be saved, which leaves the saved one as it was. */
export declare class UnsavedJiraLoginError extends Error {
    name: string;
    constructor(props: {
        path: string;
        reason: string;
    });
}
/** Raised when signing out cannot remove the login file. */
export declare class UnremovedJiraLoginError extends Error {
    name: string;
    constructor(props: {
        path: string;
        code: string;
    });
}
/** Raised when signing out removed the login file and left its keychain entry behind. */
export declare class UnremovedJiraKeychainEntryError extends Error {
    name: string;
    constructor(props: {
        service: string;
        account: string;
        reason: string;
    });
}
/** Raised when the login says its verifier is in a keychain, and none can be reached from this process. */
export declare class NoKeychainForJiraLoginError extends Error {
    name: string;
    constructor(props: {
        path: string;
    });
}
/** Raised when the keychain has no entry for the saved login. */
export declare class MissingJiraVerifierError extends Error {
    name: string;
    constructor(props: {
        path: string;
    });
}
