import type { z } from "zod";
import type { GitHubTrackerConfigSchema } from "../github-tracker-config.schema.js";

/** Raised when GitHub refuses a request because the token lacks a scope. */
export class GitHubMissingScopeError extends Error {
  override name = "GitHubMissingScopeError";

  constructor(props: { scope: string; signIn: z.output<typeof GitHubTrackerConfigSchema>["signIn"]; cause: unknown }) {
    super(GitHubMissingScopeError.advice(props), { cause: props.cause });
  }

  /** What is missing and how to add it, which differs by where the token comes from. */
  static advice(props: { scope: string; signIn: z.output<typeof GitHubTrackerConfigSchema>["signIn"] }): string {
    return props.signIn === "gh-login"
      ? `The gh login lacks the "${props.scope}" scope. Add it with: gh auth refresh --hostname github.com --scopes ${props.scope}`
      : `The GitHub token lacks the "${props.scope}" scope. Add the scope to that token (GITHUB_TOKEN on the command line).`;
  }
}
