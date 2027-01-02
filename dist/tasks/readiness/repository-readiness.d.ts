import { z } from "zod";
import { type Config } from "../../shared/config.js";
import type { TaskTracker } from "../task-tracker/task-tracker.js";
import type { ToolProbe } from "../tool-probe/tool-probe.js";
import type { QaDiscoverInput, QaInstructions } from "../qa-instructions/qa-instructions.js";
import type { GitHubAppIdentityCheck } from "./app-identity-check/github-app-identity-check.js";
import { type ReadinessOptions, type ReadinessReport } from "./readiness.schema.js";
declare const RepositoryReadinessPropsSchema: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    getIdentityCheck: z.ZodOptional<z.ZodCustom<() => GitHubAppIdentityCheck, () => GitHubAppIdentityCheck>>;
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
    constructor(props?: z.input<typeof RepositoryReadinessPropsSchema>);
    inspect(input: ReadinessInputs): Promise<ReadinessReport>;
    /** Gives an entry only under an OAuth token, and only when the site says what its cloud id is. */
    private inspectCloudId;
    private inspectReachability;
    private missingCredentials;
    private credentialsDetail;
}
export {};
