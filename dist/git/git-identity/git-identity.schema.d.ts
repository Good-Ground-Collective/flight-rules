import { z } from "zod";
export declare const GitIdentitySchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodString;
}, z.core.$strip>;
export type GitIdentity = z.infer<typeof GitIdentitySchema>;
