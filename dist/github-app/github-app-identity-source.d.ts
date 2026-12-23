import { z } from "zod";
import type { Config } from "../shared/config.js";
import type { Env } from "../shared/env.js";
import type { GitHubAppIdentity } from "./github-app-identity/github-app-identity.js";
import { KeyFileGuard } from "./key-file-guard.js";
import { FileInstallationTokenCache } from "./installation-token-cache.js";
export type GitHubAppConfig = Pick<Config, "githubAppId" | "githubAppSlug" | "githubAppPrivateKeyPath" | "coAuthorName" | "coAuthorEmail">;
export type GitHubAppEnv = Pick<Env, "githubAppToken" | "githubAppTokenFile" | "githubAppSlug">;
declare const SourcePropsSchema: z.ZodObject<{
    guard: z.ZodOptional<z.ZodInstanceOf<KeyFileGuard>>;
    cache: z.ZodOptional<z.ZodInstanceOf<FileInstallationTokenCache>>;
}, z.core.$strip>;
export type ConfiguredGitHubAppIdentitySourceProps = z.input<typeof SourcePropsSchema>;
/**
 * Decides, from config and environment, whether agents act as the app: token file, then env token,
 * then key, then none. The slug comes from config `githubAppSlug` first, else
 * `FLIGHT_RULES_GITHUB_APP_SLUG`; config wins even when a token is supplied.
 */
export declare class ConfiguredGitHubAppIdentitySource {
    private readonly props;
    constructor(props?: ConfiguredGitHubAppIdentitySourceProps);
    resolve(config: GitHubAppConfig, env: GitHubAppEnv): GitHubAppIdentity | undefined;
    private suppliedTokenSlug;
}
export {};
