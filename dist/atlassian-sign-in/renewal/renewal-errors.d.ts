/** Raised when there is no saved login: nobody signed in, or they have signed out since. */
export declare class NoSavedJiraLoginError extends Error {
    name: string;
    constructor();
}
/** Raised when Atlassian or the sign-in service no longer accepts the saved login. */
export declare class EndedJiraLoginError extends Error {
    name: string;
    constructor();
}
/** Raised when the service is down or busy and no access token still works. The login is kept. */
export declare class UnavailableJiraSignInServiceError extends Error {
    name: string;
    constructor();
}
/** Raised when another login was saved during a renewal and it has no access token that works. */
export declare class ChangedJiraLoginError extends Error {
    name: string;
    constructor();
}
/** Raised when the saved login names a service that it would not be safe to send it to. */
export declare class UntrustedSignInServiceError extends Error {
    name: string;
    constructor();
}
