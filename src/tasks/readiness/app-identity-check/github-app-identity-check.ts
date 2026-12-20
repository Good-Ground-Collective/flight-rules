import type { ReadinessCheck } from "../readiness.schema.js";

/** Confirms the GitHub App identity agents act as can sign in, reach the repository and do the work. */
export interface GitHubAppIdentityCheck {
  /** True when commands act as the app, which replaces the owner's token and push probes. */
  actingAsApp(): boolean;
  /** Empty when the owner is acting. `repo` is `owner/name`. */
  inspect(repo: string): Promise<ReadinessCheck[]>;
}
