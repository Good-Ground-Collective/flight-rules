export declare class MissingJiraCredentialError extends Error {
    name: string;
}
export declare class UnusableJiraAccessTokenError extends Error {
    name: string;
    constructor();
}
export declare class UnlistedJiraCredentialError extends Error {
    name: string;
    constructor();
}
export type JiraTokenFileProblem = "is missing or cannot be read" | "is empty" | "does not hold a single value of printable characters";
/** No message may carry the file's path or content. */
export declare class UnusableJiraTokenFileError extends Error {
    name: string;
    constructor(problem: JiraTokenFileProblem);
}
export declare class JiraTokenFileModeError extends Error {
    name: string;
    constructor(mode: number);
}
export declare class JiraSiteNotInLoginError extends Error {
    name: string;
    constructor(props: {
        host: string;
        covered: string[];
    });
}
export declare class UnapprovedConfluenceError extends Error {
    name: string;
    constructor();
}
