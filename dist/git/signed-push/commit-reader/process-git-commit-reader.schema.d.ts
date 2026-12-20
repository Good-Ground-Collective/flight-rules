import { z } from "zod";
export declare const ProcessGitCommitReaderPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type ProcessGitCommitReaderProps = z.input<typeof ProcessGitCommitReaderPropsSchema>;
