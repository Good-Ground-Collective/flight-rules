import { z } from "zod";
import { FileInstallationTokenCache } from "../installation-token-cache.js";
import { KeyFileGuard } from "../key-file-guard.js";
import { type GitIdentity } from "../../git/git-identity/git-identity.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";
import type { CachedInstallationToken } from "../installation-token.schema.js";
declare const KeyFilePropsSchema: z.ZodObject<{
    appId: z.ZodNumber;
    slug: z.ZodString;
    keyPath: z.ZodString;
    coAuthor: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
    }, z.core.$strip>>;
    guard: z.ZodDefault<z.ZodInstanceOf<KeyFileGuard>>;
    cache: z.ZodDefault<z.ZodInstanceOf<FileInstallationTokenCache>>;
}, z.core.$strip>;
export type KeyFileGitHubAppIdentityProps = z.input<typeof KeyFilePropsSchema>;
/** Acts as the app by signing a JWT with its private key and minting installation tokens. */
export declare class KeyFileGitHubAppIdentity implements GitHubAppIdentity {
    readonly login: string;
    private readonly props;
    private readonly bot;
    private readonly jwt;
    constructor(props: KeyFileGitHubAppIdentityProps);
    installationToken(repo: string): Promise<string>;
    /** Confirms the private key file exists and has an owner-only mode, without using it. */
    verifyKeyFile(): void;
    /** Asks GitHub which installation covers `repo`, ignoring the cached answer, and caches the new one. */
    lookupInstallation(repo: string, signal?: AbortSignal): Promise<number>;
    /** Mints a new installation token for `repo` regardless of any cached one, and caches it. */
    mintFreshToken(repo: string, signal?: AbortSignal): Promise<CachedInstallationToken>;
    evict(repo: string): void;
    botUserId(): Promise<number>;
    commitIdentity(): Promise<GitIdentity>;
    coAuthor(): GitIdentity | undefined;
    private parseRepository;
    private statusOf;
    private appOctokit;
    private installationId;
    private fetchInstallationId;
    private mint;
}
export {};
