import type { ReadinessCheck } from "../readiness.schema.js";
import { type GitHubSignInProps } from "./github-sign-in.schema.js";
import type { GitHubSignIn, GitHubSignInEvidence, GitHubTrackerSignIn } from "./github-sign-in.js";
/**
 * The tracker takes the GitHub App, then `GITHUB_TOKEN`, then the gh login.
 * Pull requests take the App, then follow `gh`: `GH_TOKEN`, `GITHUB_TOKEN`,
 * then its stored login.
 */
export declare class NodeGitHubSignIn implements GitHubSignIn {
    private readonly env;
    private readonly githubLogin;
    private readonly appLogin;
    constructor(props: GitHubSignInProps);
    tracker(): Promise<GitHubTrackerSignIn>;
    report(evidence: GitHubSignInEvidence): ReadinessCheck;
    private trackerLabel;
    /** `gh` ignores a variable that is set to nothing. */
    private pullRequestSignIn;
}
