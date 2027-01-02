import { z } from "zod";
import type { GitHubLogin } from "../../../github-login/github-login.js";
export declare const GitHubSignInPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    githubLogin: z.ZodOptional<z.ZodCustom<GitHubLogin, GitHubLogin>>;
    appLogin: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type GitHubSignInProps = z.input<typeof GitHubSignInPropsSchema>;
