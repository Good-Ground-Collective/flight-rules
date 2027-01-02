/** What to do about each setting that keeps the gh login from being asked. */
declare const refusalRemedies: {
    GH_TOKEN: string;
    GITHUB_TOKEN: string;
    FLIGHT_RULES_GH_LOGIN: string;
};
export type GhLoginRefusingSetting = keyof typeof refusalRemedies;
/** Raised when there is no token to use: the gh login is missing, or must not be asked for. */
export declare class GitHubLoginUnavailableError extends Error {
    name: string;
    constructor(props: {
        reason: string;
        refusedBy?: GhLoginRefusingSetting;
    });
}
export {};
