import { z } from "zod";
import type { Env } from "../../../../shared/env.js";
import type { JiraLoginStore } from "../../../jira-login/jira-login-store.js";

export const TerminalJiraLoginStatusPropsSchema = z.object({
  store: z.custom<JiraLoginStore>((value) => typeof value === "object" && value !== null),
  env: z.custom<Env>((value) => typeof value === "object" && value !== null),
  configuredHost: z.string().optional().describe("The Jira host commands run here use"),
  tokenVariable: z.string().optional().describe("A set variable whose Jira token is used instead of any login"),
  requestTimeoutMs: z.int().positive().max(60_000).describe("How long Jira is waited for"),
  output: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
  errorOutput: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
});

export type TerminalJiraLoginStatusProps = z.input<typeof TerminalJiraLoginStatusPropsSchema>;
