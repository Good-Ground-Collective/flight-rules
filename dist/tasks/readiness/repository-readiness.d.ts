import { z } from "zod";
import { type Config } from "../../shared/config.js";
import type { TaskTracker } from "../task-tracker/task-tracker.js";
import type { GitHubLogin } from "../../github-login/github-login.js";
import type { ToolProbe } from "../tool-probe/tool-probe.js";
import type { QaDiscoverInput, QaInstructions } from "../qa-instructions/qa-instructions.js";
import type { GitHubAppIdentityCheck } from "./app-identity-check/github-app-identity-check.js";
import { type ReadinessOptions, type ReadinessReport } from "./readiness.schema.js";
declare const RepositoryReadinessPropsSchema: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    getIdentityCheck: z.ZodOptional<z.ZodCustom<() => GitHubAppIdentityCheck, () => GitHubAppIdentityCheck>>;
    githubLogin: z.ZodOptional<z.ZodCustom<GitHubLogin, GitHubLogin>>;
}, z.core.$strip>;
export interface ReadinessInputs {
    config(): Config;
    tracker(): TaskTracker;
    configPath(): string;
    probe: ToolProbe;
    finder: {
        discover(input: QaDiscoverInput): QaInstructions;
    };
    options?: ReadinessOptions;
}
export interface RepositoryReadiness {
    inspect(input: ReadinessInputs): Promise<ReadinessReport>;
}
/** Combines existing environment checks with optional workflow evidence while preserving checks/ok consumers. */
export declare class NodeRepositoryReadiness implements RepositoryReadiness {
    private readonly cwd;
    private readonly env;
    private readonly timeoutMs;
    private readonly getIdentityCheck;
    private readonly githubLogin;
    constructor(props?: z.input<typeof RepositoryReadinessPropsSchema>);
    inspect(input: ReadinessInputs): Promise<ReadinessReport>;
    /** Reads which identity commands act as, the environment and the sign-ins for the configured tracker. */
    private resolveCredentialContext;
    private credentialsCheck;
    private githubSignInCheck;
    /** Gives an entry only under an OAuth token, and only when the site says what its cloud id is. */
    private inspectCloudId;
    /**
     * Stops waiting for the gh login's token after the time limit. `gh` is left
     * running, because stopping it while it renews a token can lose the stored login.
     */
    private inspectTrackerSignIn;
    private inspectReachability;
    private diagnostics;
    private seenSecrets;
    private missingCredentials;
    private credentialsDetail;
}
export {};
