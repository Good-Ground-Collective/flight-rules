import { z } from "zod";
export declare const TreeEntrySchema: z.ZodObject<{
    path: z.ZodString;
    mode: z.ZodString;
    type: z.ZodEnum<{
        commit: "commit";
        blob: "blob";
    }>;
    sha: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    content: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type TreeEntry = z.infer<typeof TreeEntrySchema>;
