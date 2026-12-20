import { z } from "zod";
import { FileInstallationTokenCache } from "../installation-token-cache.js";
import { KeyFileGuard } from "../key-file-guard.js";
import { type GitIdentity } from "../../git/git-identity/git-identity.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";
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
    evict(repo: string): void;
    botUserId(): Promise<number>;
    commitIdentity(): Promise<GitIdentity>;
    coAuthor(): GitIdentity | undefined;
    private statusOf;
    private appOctokit;
    private installationId;
    private mint;
}
export {};
