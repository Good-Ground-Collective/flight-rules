import { z } from 'zod';
/** Where a repository's local main checkout is, or why it cannot be named. */
export declare const CloneLocationSchema: z.ZodObject<{
    repository: z.ZodString;
    status: z.ZodEnum<{
        missing: "missing";
        found: "found";
        ambiguous: "ambiguous";
    }>;
    paths: z.ZodArray<z.ZodString>;
    reason: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type CloneLocation = z.output<typeof CloneLocationSchema>;
