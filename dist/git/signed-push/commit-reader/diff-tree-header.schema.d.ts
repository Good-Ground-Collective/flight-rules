import { z } from "zod";
export declare const DiffTreeHeaderSchema: z.ZodPipe<z.ZodString, z.ZodTransform<{
    oldMode: string;
    newMode: string;
    newSha: string;
}, string>>;
