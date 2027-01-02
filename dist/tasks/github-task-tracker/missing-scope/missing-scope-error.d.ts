import type { z } from "zod";
import type { GitHubTrackerConfigSchema } from "../github-tracker-config.schema.js";
/** Raised when GitHub refuses a request because the token lacks a scope. */
export declare class GitHubMissingScopeError extends Error {
    name: string;
    constructor(props: {
        scope: string;
        signIn: z.output<typeof GitHubTrackerConfigSchema>["signIn"];
        cause: unknown;
    });
}
