import { z } from "zod";
import type { TerminalPrompt } from "../terminal-prompt/terminal-prompt.js";
export declare const ApprovedSiteChoicePropsSchema: z.ZodObject<{
    requested: z.ZodOptional<z.ZodString>;
    configuredHost: z.ZodOptional<z.ZodString>;
    prompt: z.ZodOptional<z.ZodCustom<TerminalPrompt, TerminalPrompt>>;
    errorOutput: z.ZodCustom<NodeJS.WritableStream, NodeJS.WritableStream>;
}, z.core.$strip>;
export type ApprovedSiteChoiceProps = z.input<typeof ApprovedSiteChoicePropsSchema>;
