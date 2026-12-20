import { z } from "zod";
export declare const DiffTreeRecordSchema: z.ZodPipe<z.ZodPipe<z.ZodTuple<[z.ZodPipe<z.ZodString, z.ZodTransform<{
    oldMode: string;
    newMode: string;
    newSha: string;
}, string>>, z.ZodString], null>, z.ZodTransform<{
    oldMode: string;
    newMode: string;
    newSha: string;
    path: string;
}, [{
    oldMode: string;
    newMode: string;
    newSha: string;
}, string]>>, z.ZodObject<{
    path: z.ZodString;
    oldMode: z.ZodString;
    newMode: z.ZodString;
    newSha: z.ZodString;
}, z.core.$strip>>;
