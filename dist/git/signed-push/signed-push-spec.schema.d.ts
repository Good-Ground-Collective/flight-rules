import { z } from "zod";
export declare const SignedPushSpecSchema: z.ZodObject<{
    branch: z.ZodString;
    remote: z.ZodString;
    setUpstream: z.ZodBoolean;
}, z.core.$strip>;
export type SignedPushSpec = z.infer<typeof SignedPushSpecSchema>;
