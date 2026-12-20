import type { GitIdentity } from "../../github-app/github-app-identity/git-identity.schema.js";

/** The variables that make one git call author and commit as an identity; they beat `-c user.*` and git config. */
export class GitIdentityEnv {
  constructor(private readonly identity: GitIdentity | undefined) {}

  variables(): Record<string, string> {
    if (this.identity === undefined) return {};
    return {
      GIT_AUTHOR_NAME: this.identity.name,
      GIT_AUTHOR_EMAIL: this.identity.email,
      GIT_COMMITTER_NAME: this.identity.name,
      GIT_COMMITTER_EMAIL: this.identity.email,
    };
  }
}
