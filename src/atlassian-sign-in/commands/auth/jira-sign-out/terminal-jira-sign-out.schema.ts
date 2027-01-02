import { z } from "zod";
import type { JiraLoginStore } from "../../../jira-login/jira-login-store.js";

export const TerminalJiraSignOutPropsSchema = z.object({
  store: z.custom<JiraLoginStore>((value) => typeof value === "object" && value !== null),
  lockWaitMs: z.int().positive().describe("How long to wait for the login lock: longer than a renewal takes"),
  output: z.custom<NodeJS.WritableStream>((value) => typeof value === "object" && value !== null),
});

export type TerminalJiraSignOutProps = z.input<typeof TerminalJiraSignOutPropsSchema>;
