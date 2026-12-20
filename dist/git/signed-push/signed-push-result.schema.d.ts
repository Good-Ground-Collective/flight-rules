import { z } from "zod";
export declare const SignedPushResultSchema: z.ZodObject<{
    branch: z.ZodString;
    remote: z.ZodString;
    setUpstream: z.ZodBoolean;
    head: z.ZodString;
    commits: z.ZodArray<z.ZodObject<{
        local: z.ZodString;
        remote: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type SignedPushResult = z.infer<typeof SignedPushResultSchema>;
