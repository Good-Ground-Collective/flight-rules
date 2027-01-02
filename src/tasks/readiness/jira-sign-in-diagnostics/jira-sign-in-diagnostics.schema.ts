import { z } from "zod";
import { JiraConnectionPropsSchema } from "../../jira-task-tracker/jira-connection/jira-connection.schema.js";

export const JiraSignInDiagnosticsPropsSchema = z.object({
  connection: JiraConnectionPropsSchema,
});

export type JiraSignInDiagnosticsProps = z.input<typeof JiraSignInDiagnosticsPropsSchema>;
