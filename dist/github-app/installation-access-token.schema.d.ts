import { z } from "zod";
export declare const InstallationSchema: z.ZodObject<{
    id: z.ZodNumber;
}, z.core.$strip>;
export declare const MintResponseSchema: z.ZodPipe<z.ZodObject<{
    token: z.ZodString;
    expires_at: z.ZodString;
    permissions: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
}, z.core.$strip>, z.ZodTransform<{
    token: string;
    expiresAt: string;
    permissions: Record<string, string>;
}, {
    token: string;
    expires_at: string;
    permissions: Record<string, string>;
}>>;
