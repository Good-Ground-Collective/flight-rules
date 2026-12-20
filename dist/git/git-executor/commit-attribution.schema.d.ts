import { z } from "zod";
/** Who a commit is made as and which co-author it credits, each only when set. */
export declare const CommitAttributionSchema: z.ZodObject<{
    identity: z.ZodOptional<z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
    }, z.core.$strip>>;
    coAuthor: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type CommitAttribution = z.infer<typeof CommitAttributionSchema>;
