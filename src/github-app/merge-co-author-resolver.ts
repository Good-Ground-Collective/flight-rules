import type { ActingIdentity } from "./acting-identity.schema.js";
import type { GitIdentity } from "./github-app-identity/git-identity.schema.js";

export interface MergeCoAuthorResolver {
  /** The co-author a squash or merge credits: the configured one for an app identity, none for the owner. */
  resolve(identity: ActingIdentity): GitIdentity | undefined;
}

export class DefaultMergeCoAuthorResolver implements MergeCoAuthorResolver {
  resolve(identity: ActingIdentity): GitIdentity | undefined {
    return identity.kind === "app" ? identity.app.coAuthor() : undefined;
  }
}
