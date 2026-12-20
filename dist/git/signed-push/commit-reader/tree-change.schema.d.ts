import { z } from "zod";
export declare const TreeChangeSchema: z.ZodObject<{
    path: z.ZodString;
    oldMode: z.ZodString;
    newMode: z.ZodString;
    newSha: z.ZodString;
}, z.core.$strip>;
export type TreeChange = z.infer<typeof TreeChangeSchema>;
