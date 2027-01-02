import { z } from "zod";
export declare const PathExecutableSearchPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type PathExecutableSearchProps = z.input<typeof PathExecutableSearchPropsSchema>;
