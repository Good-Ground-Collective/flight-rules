import { z } from "zod";
export declare const InstallationTokenRequestHookPropsSchema: z.ZodObject<{
    token: z.ZodCustom<() => Promise<string>, () => Promise<string>>;
    evictToken: z.ZodOptional<z.ZodCustom<() => void, () => void>>;
}, z.core.$strip>;
