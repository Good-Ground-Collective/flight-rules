import { z } from "zod";
/** Reads, from a failed GraphQL request, the scope to add to a token that lacks one. */
export declare const MissingScopeSchema: z.ZodPipe<z.ZodObject<{
    errors: z.ZodArray<z.ZodObject<{
        message: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>, z.ZodTransform<string, {
    errors: {
        message: string;
    }[];
}>>;
