import { z } from "zod";
export declare const SignedPushResultCommitSchema: z.ZodObject<{
    local: z.ZodString;
    remote: z.ZodString;
}, z.core.$strip>;
