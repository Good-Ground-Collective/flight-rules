import type { JiraConnection } from "../../jira-task-tracker/jira-connection/jira-connection.schema.js";
import { RedactedProbeDiagnostics, type ProbeDiagnostics } from "../probe-diagnostics.js";
import { JiraSignInDiagnosticsPropsSchema, type JiraSignInDiagnosticsProps } from "./jira-sign-in-diagnostics.schema.js";
import type { JiraSignInDiagnostics } from "./jira-sign-in-diagnostics.js";

export class NodeJiraSignInDiagnostics implements JiraSignInDiagnostics {
  private readonly connection: JiraConnection;
  private readonly savedLogin: boolean;
  private failure: Error | undefined;

  constructor(props: JiraSignInDiagnosticsProps) {
    const parsed = JiraSignInDiagnosticsPropsSchema.parse(props);
    this.connection = parsed.connection;
    this.savedLogin = parsed.savedLogin;
  }

  async currentTokens(): Promise<string[]> {
    if (!("accessToken" in this.connection) || this.failure !== undefined) return [];
    try {
      return [await this.connection.accessToken()];
    } catch (error) {
      if (this.savedLogin && error instanceof Error) this.failure = error;
      return [];
    }
  }

  savedLoginFailure(): Error | undefined {
    return this.failure;
  }

  async redactorSince(env: Record<string, string | undefined>, tokensBefore: string[]): Promise<ProbeDiagnostics> {
    const tokensNow = await this.currentTokens();
    return new RedactedProbeDiagnostics({ env, secrets: [...tokensBefore, ...tokensNow] });
  }

  refusalRemedy(): string | undefined {
    if (!("accessToken" in this.connection)) return undefined;
    if (this.savedLogin) {
      return "The saved Jira login was refused, or lacks a scope flight-rules needs. Sign in again with `flight-rules auth login jira`, then rerun.";
    }
    return "The OAuth token may have expired, or be missing a scope flight-rules needs. Supply a current token with the scopes listed in the flight-rules README, then rerun.";
  }
}
