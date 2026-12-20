import { z } from "zod";
export declare const GitDataTreeRequestSchema: z.ZodPipe<z.ZodObject<{
    baseTree: z.ZodOptional<z.ZodString>;
    entries: z.ZodArray<z.ZodObject<{
        path: z.ZodString;
        mode: z.ZodString;
        type: z.ZodEnum<{
            commit: "commit";
            blob: "blob";
        }>;
        sha: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        content: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>, z.ZodTransform<{
    base_tree?: string;
    tree: {
        path: string;
        mode: string;
        type: "commit" | "blob";
        sha?: string | null | undefined;
        content?: string | undefined;
    }[];
}, {
    entries: {
        path: string;
        mode: string;
        type: "commit" | "blob";
        sha?: string | null | undefined;
        content?: string | undefined;
    }[];
    baseTree?: string | undefined;
}>>;
export type GitDataTreeRequestInput = z.input<typeof GitDataTreeRequestSchema>;
