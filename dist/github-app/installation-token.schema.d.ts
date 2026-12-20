import { z } from "zod";
export declare const CachedInstallationTokenSchema: z.ZodObject<{
    token: z.ZodString;
    expiresAt: z.ZodString;
    permissions: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
}, z.core.$strip>;
export type CachedInstallationToken = z.infer<typeof CachedInstallationTokenSchema>;
