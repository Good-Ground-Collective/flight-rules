import { z } from "zod";
import { type ReadinessCheck, type Workflow, type WorkflowEvidence } from "./readiness.schema.js";
declare const WorkflowPreflightPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    worktreeRoot: z.ZodOptional<z.ZodString>;
    getSecrets: z.ZodOptional<z.ZodCustom<() => string[], () => string[]>>;
}, z.core.$strip>;
export interface WorkflowPreflight {
    inspect(workflow: Workflow, evidence?: WorkflowEvidence): Promise<ReadinessCheck[]>;
}
/** Checks the environment; programmatic callers may opt into additional host evidence checks. */
export declare class NodeWorkflowPreflight implements WorkflowPreflight {
    private readonly cwd;
    private readonly env;
    private readonly timeoutMs;
    private readonly worktreeRoot;
    private readonly getSecrets;
    constructor(props: z.input<typeof WorkflowPreflightPropsSchema>);
    inspect(workflow: Workflow, evidence?: WorkflowEvidence): Promise<ReadinessCheck[]>;
    private hostChecks;
    private pnpmStoreFilesystem;
    private command;
    private remoteRead;
    private checkoutContext;
    private localWrite;
    private gitWrite;
}
export {};
