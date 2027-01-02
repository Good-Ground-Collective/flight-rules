import { z } from "zod";
import { JiraConnectionPropsSchema } from "../../jira-task-tracker/jira-connection/jira-connection.schema.js";

export const JiraSignInDiagnosticsPropsSchema = z.object({
  connection: JiraConnectionPropsSchema,
  savedLogin: z.boolean().default(false).describe("The connection signs in with the saved login"),
});

export type JiraSignInDiagnosticsProps = z.input<typeof JiraSignInDiagnosticsPropsSchema>;
