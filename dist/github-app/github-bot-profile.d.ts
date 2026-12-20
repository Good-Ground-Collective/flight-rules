import { z } from "zod";
import { FileInstallationTokenCache } from "./installation-token-cache.js";
import type { GitIdentity } from "./github-app-identity/git-identity.schema.js";
declare const GitHubBotProfilePropsSchema: z.ZodObject<{
    slug: z.ZodString;
    store: z.ZodOptional<z.ZodObject<{
        appId: z.ZodNumber;
        cache: z.ZodInstanceOf<FileInstallationTokenCache>;
    }, z.core.$strip>>;
    token: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type GitHubBotProfileProps = z.input<typeof GitHubBotProfilePropsSchema>;
/** The app's bot user, `<slug>[bot]`, whose id forms its noreply email. */
export declare class GitHubBotProfile {
    private readonly slug;
    private readonly token;
    private readonly store;
    private id;
    constructor(props: GitHubBotProfileProps);
    login(): string;
    userId(): Promise<number>;
    commitIdentity(): Promise<GitIdentity>;
}
export {};
