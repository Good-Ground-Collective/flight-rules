import type { ProbeDiagnostics } from "../probe-diagnostics.js";
/** What a report about a Jira connection needs to know of its sign-in. */
export interface JiraSignInDiagnostics {
    /**
     * The OAuth access token as it stands now, for hiding it from output. Empty for an API token, which
     * its environment variable already covers, and when the token can't be read.
     */
    currentTokens(): Promise<string[]>;
    /**
     * Why the saved login gave no token when {@link currentTokens} asked, which may have renewed it. It is
     * not asked again after that, so that a report does not wait twice for a renewal that fails.
     */
    savedLoginFailure(): Error | undefined;
    /**
     * Hides the token as it was before a request and as it stands after it, because a token file may
     * have been renewed in between. Also hides what `env` names as a credential.
     */
    redactorSince(env: Record<string, string | undefined>, tokensBefore: string[]): Promise<ProbeDiagnostics>;
    /** The advice for a 401, where this sign-in has its own. */
    refusalRemedy(): string | undefined;
}
