import { z } from "zod";
export declare const PathCommandVersionPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type PathCommandVersionProps = z.input<typeof PathCommandVersionPropsSchema>;
