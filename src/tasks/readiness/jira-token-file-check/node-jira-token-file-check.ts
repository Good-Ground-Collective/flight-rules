import { FileJiraAccessTokenSource } from "../../jira-task-tracker/jira-connection/access-token-source/file-jira-access-token-source.js";
import { JiraTokenFileModeError } from "../../jira-task-tracker/jira-connection/jira-connection-errors.js";
import { RedactedProbeDiagnostics } from "../probe-diagnostics.js";
import type { ReadinessCheck } from "../readiness.schema.js";
import { JiraTokenFileCheckPropsSchema, type JiraTokenFileCheckProps } from "./jira-token-file-check.schema.js";
import type { JiraTokenFileCheck } from "./jira-token-file-check.js";

/** Advisory, because whoever supplies the token owns the file. */
export class NodeJiraTokenFileCheck implements JiraTokenFileCheck {
  private readonly source: FileJiraAccessTokenSource;
  private readonly diagnostics = new RedactedProbeDiagnostics({ env: {} });

  constructor(props: JiraTokenFileCheckProps) {
    this.source = new FileJiraAccessTokenSource(JiraTokenFileCheckPropsSchema.parse(props));
  }

  async inspect(): Promise<ReadinessCheck> {
    const name = "jira:token-file-mode";
    try {
      await this.source.verifyTokenFileMode();
      return {
        name,
        ok: true,
        required: false,
        detail: "the file named by JIRA_OAUTH_TOKEN_FILE is accessible only to its owner",
      };
    } catch (error) {
      if (error instanceof JiraTokenFileModeError) {
        return {
          name,
          ok: false,
          required: false,
          code: "PERMISSION_DENIED",
          detail: error.message,
          remedy: "Run chmod 600 on the file named by JIRA_OAUTH_TOKEN_FILE.",
        };
      }
      return this.diagnostics.failure(name, error, false, "CONFIGURATION");
    }
  }
}
