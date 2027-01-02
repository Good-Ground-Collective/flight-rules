import { z } from "zod";
/** What the browser came back with: a ticket, the person's refusal, or a failure at Atlassian. */
export type CallbackAnswer = {
    kind: "ticket";
    ticket: string;
} | {
    kind: "declined";
} | {
    kind: "failed";
};
/**
 * The address a browser is sent back to, whole or as a request line has it, read into its state and
 * its answer. An error wins over a ticket, and an address with neither is no answer.
 */
export declare const CallbackAnswerSchema: z.ZodPipe<z.ZodPipe<z.ZodPipe<z.ZodString, z.ZodTransform<{
    path: string;
}, string>>, z.ZodObject<{
    path: z.ZodLiteral<"/callback">;
    state: z.ZodString;
    ticket: z.ZodOptional<z.ZodString>;
    error: z.ZodOptional<z.ZodString>;
}, z.core.$strip>>, z.ZodTransform<{
    state: string;
    answer: CallbackAnswer;
}, {
    path: "/callback";
    state: string;
    ticket?: string | undefined;
    error?: string | undefined;
}>>;
