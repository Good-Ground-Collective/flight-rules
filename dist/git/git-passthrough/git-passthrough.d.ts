import { spawn } from "node:child_process";
import { z } from "zod";
declare const NodeGitPassthroughPropsSchema: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    extraEnv: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
    spawn: z.ZodDefault<z.ZodCustom<typeof spawn, typeof spawn>>;
}, z.core.$strip>;
export type NodeGitPassthroughProps = z.input<typeof NodeGitPassthroughPropsSchema>;
/** Runs git exactly as given, with the terminal attached, and reports how it exited. */
export interface GitPassthrough {
    run(args: readonly string[]): Promise<number>;
}
/** Spawns the host git with inherited stdio so the person at the terminal sees git's own output and prompts. */
export declare class NodeGitPassthrough implements GitPassthrough {
    private readonly cwd;
    private readonly env;
    private readonly extraEnv;
    private readonly spawnProcess;
    constructor(props?: NodeGitPassthroughProps);
    run(args: readonly string[]): Promise<number>;
}
export {};
