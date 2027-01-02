import { z } from "zod";
export declare const ReadlineTerminalPromptPropsSchema: z.ZodObject<{
    input: z.ZodCustom<NodeJS.ReadableStream, NodeJS.ReadableStream>;
    output: z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>;
}, z.core.$strip>;
export type ReadlineTerminalPromptProps = z.input<typeof ReadlineTerminalPromptPropsSchema>;
