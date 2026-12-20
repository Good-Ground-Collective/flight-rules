import { z } from "zod";
export declare const GitDataCommitVerificationSchema: z.ZodObject<{
    verified: z.ZodBoolean;
    reason: z.ZodString;
}, z.core.$strip>;
