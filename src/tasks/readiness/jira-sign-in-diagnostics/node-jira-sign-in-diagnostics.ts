import type { JiraConnection } from "../../jira-task-tracker/jira-connection/jira-connection.schema.js";
import { RedactedProbeDiagnostics, type ProbeDiagnostics } from "../probe-diagnostics.js";
import { JiraSignInDiagnosticsPropsSchema, type JiraSignInDiagnosticsProps } from "./jira-sign-in-diagnostics.schema.js";
import type { JiraSignInDiagnostics } from "./jira-sign-in-diagnostics.js";

export class NodeJiraSignInDiagnostics implements JiraSignInDiagnostics {
  private readonly connection: JiraConnection;

  constructor(props: JiraSignInDiagnosticsProps) {
    this.connection = JiraSignInDiagnosticsPropsSchema.parse(props).connection;
  }

  async currentTokens(): Promise<string[]> {
    if (!("accessToken" in this.connection)) return [];
    try {
      return [await this.connection.accessToken()];
    } catch {
      return [];
    }
  }

  async redactorSince(env: Record<string, string | undefined>, tokensBefore: string[]): Promise<ProbeDiagnostics> {
    const tokensNow = await this.currentTokens();
    return new RedactedProbeDiagnostics({ env, secrets: [...tokensBefore, ...tokensNow] });
  }

  refusalRemedy(): string | undefined {
    if (!("accessToken" in this.connection)) return undefined;
    return "The OAuth token may have expired, or be missing a scope flight-rules needs. Supply a current token with the scopes listed in the flight-rules README, then rerun.";
  }
}
