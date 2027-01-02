import { z } from "zod";

export const ReadlineTerminalPromptPropsSchema = z.object({
  input: z.custom<NodeJS.ReadableStream>((value) => typeof value === "object" && value !== null),
  output: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
});

export type ReadlineTerminalPromptProps = z.input<typeof ReadlineTerminalPromptPropsSchema>;
