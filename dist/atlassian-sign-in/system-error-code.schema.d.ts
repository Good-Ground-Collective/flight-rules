import { z } from "zod";
/** The code Node gives a failed system call, and nothing else of the error. */
export declare const SystemErrorCodeSchema: z.ZodCatch<z.ZodPipe<z.ZodObject<{
    code: z.ZodString;
}, z.core.$strip>, z.ZodTransform<string, {
    code: string;
}>>>;
