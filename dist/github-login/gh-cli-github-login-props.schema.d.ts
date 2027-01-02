import { z } from "zod";
import type { ExecFileFn } from "../pr/pull-request-host/exec-file.js";
export declare const GhCliGitHubLoginPropsSchema: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    execFileFn: z.ZodOptional<z.ZodCustom<ExecFileFn, ExecFileFn>>;
}, z.core.$strip>;
export type GhCliGitHubLoginProps = z.input<typeof GhCliGitHubLoginPropsSchema>;
