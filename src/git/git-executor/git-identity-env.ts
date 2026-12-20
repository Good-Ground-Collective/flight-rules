import type { GitIdentity } from "../git-identity/git-identity.schema.js";
import { GitIdentityEnvPropsSchema, type GitIdentityEnvProps } from "./git-identity-env.schema.js";

/** The variables that make one git call author and commit as an identity; they beat `-c user.*` and git config. */
export class GitIdentityEnv {
  private readonly identity: GitIdentity | undefined;

  constructor(props: GitIdentityEnvProps) {
    this.identity = GitIdentityEnvPropsSchema.parse(props).identity;
  }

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
