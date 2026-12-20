import { z } from "zod";
import { type GitIdentity } from "../../git/git-identity/git-identity.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";
declare const EnvTokenPropsSchema: z.ZodObject<{
    token: z.ZodString;
    slug: z.ZodString;
    coAuthor: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type EnvTokenGitHubAppIdentityProps = z.input<typeof EnvTokenPropsSchema>;
/** Acts as the app with a ready-made token handed in through the environment. */
export declare class EnvTokenGitHubAppIdentity implements GitHubAppIdentity {
    readonly login: string;
    private readonly token;
    private readonly appCoAuthor;
    private readonly bot;
    constructor(props: EnvTokenGitHubAppIdentityProps);
    installationToken(): Promise<string>;
    evict(): void;
    /**
     * Reads `repo` with the supplied token to prove the installation covers it.
     * A 404 means the token's installation does not cover the repository and throws {@link AppNotInstalledError};
     * any other failure propagates unchanged so the caller can classify it.
     */
    verifyRepositoryAccess(repo: string, signal?: AbortSignal): Promise<void>;
    botUserId(): Promise<number>;
    commitIdentity(): Promise<GitIdentity>;
    coAuthor(): GitIdentity | undefined;
}
export {};
