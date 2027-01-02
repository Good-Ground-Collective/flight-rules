import { z } from "zod";
import type { TerminalPrompt } from "../terminal-prompt/terminal-prompt.js";

export const ApprovedSiteChoicePropsSchema = z.object({
  requested: z.string().optional().describe("The site named with --site"),
  configuredHost: z.string().optional().describe("The Jira host commands run here use"),
  prompt: z
    .custom<TerminalPrompt>((value) => typeof value === "object" && value !== null)
    .optional()
    .describe("Absent when there is no one to ask"),
  errorOutput: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
});

export type ApprovedSiteChoiceProps = z.input<typeof ApprovedSiteChoicePropsSchema>;
