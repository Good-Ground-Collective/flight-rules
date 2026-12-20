import { z } from "zod";
export declare const RangeCommitLineSchema: z.ZodPipe<z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodTuple<[z.ZodString], z.ZodString>>, z.ZodTransform<{
    sha: string;
    parents: string[];
}, [string, ...string[]]>>;
