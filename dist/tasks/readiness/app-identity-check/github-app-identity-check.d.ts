import type { ReadinessCheck } from "../readiness.schema.js";
export interface IdentityInspectOptions {
    /** The longest any single GitHub request may take before the check fails with a timeout. */
    timeoutMs: number;
}
/** Confirms the GitHub App identity agents act as can sign in, reach the repository and do the work. */
export interface GitHubAppIdentityCheck {
    /** The app's bot login when commands act as the app, which replaces the owner's token and push probes. */
    appLogin(): string | undefined;
    /** Empty when the owner is acting. `repo` is `owner/name`. */
    inspect(repo: string, options: IdentityInspectOptions): Promise<ReadinessCheck[]>;
}
