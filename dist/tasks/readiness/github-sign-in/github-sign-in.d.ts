import type { TrackerPing } from "../../task-tracker/task-tracker.js";
import type { ReadinessCheck } from "../readiness.schema.js";
/** What the GitHub tracker signs its requests with; `reason` says why the gh login gave no token. */
export type GitHubTrackerSignIn = {
    source: "app";
    appLogin: string;
} | {
    source: "GITHUB_TOKEN";
} | {
    source: "gh-login";
} | {
    source: "none";
    reason?: string;
};
export interface GitHubSignInEvidence {
    /** Undefined when the tracker is not GitHub. */
    trackerSignIn: GitHubTrackerSignIn | undefined;
    /** Whether `gh auth status` succeeded. */
    ghAuthenticated: boolean;
    /** The tracker's answer to its ping; undefined when it was not asked or did not answer. */
    ping: TrackerPing | undefined;
}
/** Which GitHub sign-in the tracker and pull requests each use. */
export interface GitHubSignIn {
    /** Asks the gh login for its token when nothing ahead of it signs the tracker in. */
    tracker(): Promise<GitHubTrackerSignIn>;
    /** An advisory check naming both sign-ins and what is known about the tracker token's scopes. */
    report(evidence: GitHubSignInEvidence): ReadinessCheck;
}
