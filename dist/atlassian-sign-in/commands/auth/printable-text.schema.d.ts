import { z } from "zod";
/** Text from Atlassian made safe to print: nothing in it can move the cursor, add a line or reorder the rest. */
export declare const PrintableTextSchema: z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>;
