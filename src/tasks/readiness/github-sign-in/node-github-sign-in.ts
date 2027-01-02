import type { GitHubLogin } from "../../../github-login/github-login.js";
import { GitHubLoginUnavailableError } from "../../../github-login/github-login-unavailable-error.js";
import { EnvLoader } from "../../../shared/env.js";
import { GitHubMissingScopeError } from "../../github-task-tracker/missing-scope/missing-scope-error.js";
import type { ReadinessCheck } from "../readiness.schema.js";
import { GitHubSignInPropsSchema, type GitHubSignInProps } from "./github-sign-in.schema.js";
import type { GitHubSignIn, GitHubSignInEvidence, GitHubTrackerSignIn } from "./github-sign-in.js";

/** The scope initiatives (GitHub Projects) need, which a normal gh login may lack. */
const projectScope = "project";

/**
 * The tracker takes the GitHub App, then `GITHUB_TOKEN`, then the gh login.
 * Pull requests take the App, then follow `gh`: `GH_TOKEN`, `GITHUB_TOKEN`,
 * then its stored login.
 */
export class NodeGitHubSignIn implements GitHubSignIn {
  private readonly env: Record<string, string | undefined>;
  private readonly githubLogin: GitHubLogin | undefined;
  private readonly appLogin: string | undefined;

  constructor(props: GitHubSignInProps) {
    const parsed = GitHubSignInPropsSchema.parse({ ...props, env: { ...props.env } });
    this.env = props.env;
    this.githubLogin = parsed.githubLogin;
    this.appLogin = parsed.appLogin;
  }

  async tracker(): Promise<GitHubTrackerSignIn> {
    if (this.appLogin !== undefined) return { source: "app", appLogin: this.appLogin };
    if (new EnvLoader().load(this.env).githubToken?.trim()) return { source: "GITHUB_TOKEN" };
    if (this.githubLogin === undefined) return { source: "none" };

    try {
      await this.githubLogin.token();
      return { source: "gh-login" };
    } catch (error) {
      if (!(error instanceof GitHubLoginUnavailableError)) throw error;
      return { source: "none", reason: error.message };
    }
  }

  report(evidence: GitHubSignInEvidence): ReadinessCheck {
    const { trackerSignIn, ping } = evidence;
    const pullRequests = `pull requests: ${this.pullRequestSignIn(evidence)}`;
    const check = { name: "github:sign-in", ok: true, required: false };
    if (trackerSignIn === undefined) return { ...check, detail: pullRequests };

    const detail = `tracker: ${this.trackerLabel(trackerSignIn)}; ${pullRequests}`;
    if (ping === undefined) return { ...check, detail };
    if (ping.tokenScopes === undefined) {
      return { ...check, detail: `${detail}; the tracker token's scopes can't be listed` };
    }
    if (ping.tokenScopes.includes(projectScope)) return { ...check, detail };

    const advice = GitHubMissingScopeError.advice({
      scope: projectScope,
      signIn: trackerSignIn.source === "gh-login" ? "gh-login" : "token",
    });
    return { ...check, ok: false, code: "PERMISSION_DENIED", detail: `${detail}. ${advice}` };
  }

  private trackerLabel(signIn: GitHubTrackerSignIn): string {
    if (signIn.source === "app") return `GitHub App ${signIn.appLogin}`;
    return signIn.source === "gh-login" ? "gh login" : signIn.source;
  }

  /** `gh` ignores a variable that is set to nothing. */
  private pullRequestSignIn({ trackerSignIn, ghAuthenticated }: GitHubSignInEvidence): string {
    if (this.appLogin !== undefined) return `GitHub App ${this.appLogin}`;

    const env = new EnvLoader().load(this.env);
    if (env.ghToken) return "GH_TOKEN";
    if (env.githubToken) return "GITHUB_TOKEN";
    return trackerSignIn?.source === "gh-login" || ghAuthenticated ? "gh login" : "none";
  }
}
