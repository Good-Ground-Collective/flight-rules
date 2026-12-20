import { z } from "zod";
export declare const GitDataCommitResponseSchema: z.ZodObject<{
    sha: z.ZodString;
    verification: z.ZodObject<{
        verified: z.ZodBoolean;
        reason: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>;
