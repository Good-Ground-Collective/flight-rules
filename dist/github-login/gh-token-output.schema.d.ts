import { z } from "zod";
/** What `gh auth token` prints: one token, with nothing but whitespace around it. */
export declare const GhTokenOutputSchema: z.ZodPipe<z.ZodString, z.ZodString>;
