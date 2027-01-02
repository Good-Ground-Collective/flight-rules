import { z } from "zod";
export declare const GitHubTrackerConfigSchema: z.ZodObject<{
    token: z.ZodUnion<readonly [z.ZodString, z.ZodCustom<() => Promise<string>, () => Promise<string>>]>;
    evictToken: z.ZodOptional<z.ZodCustom<() => void, () => void>>;
    signIn: z.ZodDefault<z.ZodEnum<{
        token: "token";
        "gh-login": "gh-login";
    }>>;
    owner: z.ZodString;
    repo: z.ZodString;
    baseUrl: z.ZodOptional<z.ZodURL>;
}, z.core.$strip>;
