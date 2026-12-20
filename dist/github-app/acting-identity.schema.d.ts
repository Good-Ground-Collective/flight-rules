import type { GitHubAppIdentity } from "./github-app-identity/github-app-identity.js";
/** Who a command acts as: the owner's own account, or the configured GitHub App. */
export type ActingIdentity = {
    kind: "owner";
} | {
    kind: "app";
    app: GitHubAppIdentity;
};
