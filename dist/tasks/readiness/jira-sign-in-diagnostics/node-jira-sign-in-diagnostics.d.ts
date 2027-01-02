import { type ProbeDiagnostics } from "../probe-diagnostics.js";
import { type JiraSignInDiagnosticsProps } from "./jira-sign-in-diagnostics.schema.js";
import type { JiraSignInDiagnostics } from "./jira-sign-in-diagnostics.js";
export declare class NodeJiraSignInDiagnostics implements JiraSignInDiagnostics {
    private readonly connection;
    private readonly savedLogin;
    private failure;
    constructor(props: JiraSignInDiagnosticsProps);
    currentTokens(): Promise<string[]>;
    savedLoginFailure(): Error | undefined;
    redactorSince(env: Record<string, string | undefined>, tokensBefore: string[]): Promise<ProbeDiagnostics>;
    refusalRemedy(): string | undefined;
}
