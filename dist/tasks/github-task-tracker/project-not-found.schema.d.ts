import { z } from "zod";
export declare const ProjectNotFoundSchema: z.ZodObject<{
    errors: z.ZodArray<z.ZodObject<{
        type: z.ZodOptional<z.ZodString>;
        path: z.ZodOptional<z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
