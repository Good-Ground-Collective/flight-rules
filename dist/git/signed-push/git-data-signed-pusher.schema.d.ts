import { z } from "zod";
import type { GitHubAppIdentity } from "../../github-app/github-app-identity/github-app-identity.js";
export declare const GitDataSignedPusherPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    app: z.ZodCustom<GitHubAppIdentity, GitHubAppIdentity>;
}, z.core.$strip>;
export type GitDataSignedPusherProps = z.input<typeof GitDataSignedPusherPropsSchema>;
