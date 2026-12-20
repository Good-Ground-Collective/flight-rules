import { z } from 'zod';
/** The `message` GitHub puts in the JSON body of an Update branch reply; undefined when the body is not JSON or has none. */
export declare const UpdateBranchResponseSchema: z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<any, string>>, z.ZodPipe<z.ZodObject<{
    message: z.ZodString;
}, z.core.$strip>, z.ZodTransform<string, {
    message: string;
}>>>;
