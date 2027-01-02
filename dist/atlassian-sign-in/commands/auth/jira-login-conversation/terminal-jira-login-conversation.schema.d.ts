import { z } from "zod";
import type { BrowserOpener } from "../../../browser-opener/browser-opener.js";
import type { BrowserSignIn } from "../../../browser-sign-in/browser-sign-in.js";
import type { TerminalPrompt } from "../terminal-prompt/terminal-prompt.js";
export declare const TerminalJiraLoginConversationPropsSchema: z.ZodObject<{
    signIn: z.ZodCustom<BrowserSignIn, BrowserSignIn>;
    opener: z.ZodCustom<BrowserOpener, BrowserOpener>;
    prompt: z.ZodOptional<z.ZodCustom<TerminalPrompt, TerminalPrompt>>;
    output: z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>;
    errorOutput: z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>;
    configuredHost: z.ZodOptional<z.ZodString>;
    tokenVariable: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type TerminalJiraLoginConversationProps = z.input<typeof TerminalJiraLoginConversationPropsSchema>;
