import { z } from "zod";
import { type GitIdentity } from "../../git/git-identity/git-identity.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";
declare const FileTokenPropsSchema: z.ZodObject<{
    tokenFile: z.ZodString;
    slug: z.ZodString;
    coAuthor: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type FileTokenGitHubAppIdentityProps = z.input<typeof FileTokenPropsSchema>;
/**
 * Acts as the app with an installation token that whoever started the session keeps current in a file.
 * The file is read on every use and nothing is held in memory, so a rewritten token takes effect at once.
 */
export declare class FileTokenGitHubAppIdentity implements GitHubAppIdentity {
    readonly login: string;
    private readonly props;
    private knownBot;
    constructor(props: FileTokenGitHubAppIdentityProps);
    installationToken(): Promise<string>;
    evict(): void;
    verifyTokenFileMode(): Promise<void>;
    /** As {@link EnvTokenGitHubAppIdentity.verifyRepositoryAccess}, with the token the file holds now. */
    verifyRepositoryAccess(repo: string, signal?: AbortSignal): Promise<void>;
    botUserId(): Promise<number>;
    commitIdentity(): Promise<GitIdentity>;
    coAuthor(): GitIdentity | undefined;
    /** Keeps a profile only once its lookup succeeds, so a retry after a failed one uses the current token. */
    private bot;
    /** Drops the underlying error for the same reason as {@link FileTokenGitHubAppIdentity.readTokenFile}. */
    private tokenFileStats;
    /** The underlying error is dropped because it quotes the variable's value, which may be a misplaced token. */
    private readTokenFile;
}
export {};
