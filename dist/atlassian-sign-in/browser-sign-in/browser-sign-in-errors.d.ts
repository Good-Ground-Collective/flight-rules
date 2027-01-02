/** Who a sign-in sends requests to. */
export type SignInParty = "the sign-in service" | "Atlassian";
export declare class SignInPortTakenError extends Error {
    name: string;
    constructor(props: {
        port: number;
    });
}
/** Raised when nothing can listen on this computer for the browser's answer. */
export declare class SignInListenerError extends Error {
    name: string;
    constructor(props: {
        code: string;
    });
}
export declare class SignInTimedOutError extends Error {
    name: string;
    constructor();
}
export declare class SignInCancelledError extends Error {
    name: string;
    constructor();
}
export declare class SignInDeclinedError extends Error {
    name: string;
    constructor();
}
/** Raised when Atlassian reports anything else than a refusal by the person. */
export declare class SignInFailedAtAtlassianError extends Error {
    name: string;
    constructor();
}
/** Raised when the sign-in service does not accept the answer, which lasts only a short while. */
export declare class SignInAnswerRefusedError extends Error {
    name: string;
    constructor();
}
export declare class SignInRateLimitedError extends Error {
    name: string;
    constructor(props: {
        retryAfterSeconds: number | undefined;
    });
}
/** Raised when the sign-in service cannot get an answer out of Atlassian. */
export declare class AtlassianUnavailableForSignInError extends Error {
    name: string;
    constructor();
}
/** Raised when a request is answered with a status that has no other meaning here. */
export declare class UnexpectedSignInStatusError extends Error {
    name: string;
    constructor(props: {
        party: SignInParty;
        status: number;
    });
}
/** Raised when a request cannot be delivered or its answer cannot be received. */
export declare class SignInUnreachableError extends Error {
    name: string;
    constructor(props: {
        party: SignInParty;
    });
}
export declare class SignInRequestTimedOutError extends Error {
    name: string;
    constructor(props: {
        party: SignInParty;
    });
}
export declare class MalformedSignInAnswerError extends Error {
    name: string;
    constructor(props: {
        party: SignInParty;
    });
}
export declare class NoJiraSiteError extends Error {
    name: string;
    constructor();
}
