import { z } from "zod";
export type ExecFileFn = (file: string, args: readonly string[], options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
}) => Promise<{
    stdout: string;
    stderr: string;
}>;
export declare const NodeGitExecutorPropsSchema: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    execFile: z.ZodOptional<z.ZodCustom<ExecFileFn, ExecFileFn>>;
}, z.core.$strip>;
export declare const PushSpecSchema: z.ZodObject<{
    branch: z.ZodString;
    remote: z.ZodDefault<z.ZodString>;
    setUpstream: z.ZodDefault<z.ZodBoolean>;
    force: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type PushSpec = z.input<typeof PushSpecSchema>;
export declare const CommitSpecSchema: z.ZodObject<{
    identity: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
    }, z.core.$strip>>;
    coAuthor: z.ZodOptional<z.ZodString>;
    message: z.ZodOptional<z.ZodString>;
    files: z.ZodDefault<z.ZodArray<z.ZodString>>;
    all: z.ZodDefault<z.ZodBoolean>;
    amend: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type CommitSpec = z.input<typeof CommitSpecSchema>;
