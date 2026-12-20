import { z } from "zod";
import type { GitIdentity } from "./github-app-identity/git-identity.schema.js";
declare const GitHubBotProfilePropsSchema: z.ZodObject<{
    slug: z.ZodString;
    store: z.ZodOptional<z.ZodObject<{
        appId: z.ZodNumber;
        cache: z.ZodCustom<import("./bot-user-id-cache.js").BotUserIdCache, import("./bot-user-id-cache.js").BotUserIdCache>;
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
