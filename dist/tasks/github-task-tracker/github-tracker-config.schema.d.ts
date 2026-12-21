import { z } from "zod";
export declare const GitHubTrackerConfigSchema: z.ZodObject<{
    token: z.ZodUnion<readonly [z.ZodString, z.ZodCustom<() => Promise<string>, () => Promise<string>>]>;
    evictToken: z.ZodOptional<z.ZodCustom<() => void, () => void>>;
    owner: z.ZodString;
    repo: z.ZodString;
    baseUrl: z.ZodOptional<z.ZodURL>;
}, z.core.$strip>;
