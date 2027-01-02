import { z } from "zod";
import type { BrowserOpener } from "../../../browser-opener/browser-opener.js";
import type { BrowserSignIn } from "../../../browser-sign-in/browser-sign-in.js";
import type { TerminalPrompt } from "../terminal-prompt/terminal-prompt.js";

export const TerminalJiraLoginConversationPropsSchema = z.object({
  signIn: z.custom<BrowserSignIn>((value) => typeof value === "object" && value !== null),
  opener: z.custom<BrowserOpener>((value) => typeof value === "object" && value !== null),
  prompt: z
    .custom<TerminalPrompt>((value) => typeof value === "object" && value !== null)
    .optional()
    .describe("Absent when there is no terminal to ask or paste into"),
  output: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
  errorOutput: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
  configuredHost: z.string().optional().describe("The Jira host commands run here use"),
  tokenVariable: z.string().optional().describe("A set variable whose Jira token is used instead of any login"),
});

export type TerminalJiraLoginConversationProps = z.input<typeof TerminalJiraLoginConversationPropsSchema>;
