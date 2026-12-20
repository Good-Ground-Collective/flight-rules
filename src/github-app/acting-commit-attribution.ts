import type { CommitAttribution } from "../git/git-executor/commit-attribution.schema.js";
import {
  ActingCommitAttributionPropsSchema,
  type ActingCommitAttributionProps,
} from "./acting-commit-attribution.schema.js";

/**
 * What a commit made as the acting identity needs: the app commits as its bot
 * user and credits the configured co-author; the owner commits as git config
 * says and credits nobody.
 */
export class ActingCommitAttribution {
  private readonly getIdentity: ActingCommitAttributionProps["getIdentity"];

  constructor(props: ActingCommitAttributionProps) {
    this.getIdentity = ActingCommitAttributionPropsSchema.parse(props).getIdentity;
  }

  async resolve(): Promise<CommitAttribution> {
    const acting = this.getIdentity();
    if (acting.kind === "owner") return {};
    const coAuthor = acting.app.coAuthor();
    return {
      identity: await acting.app.commitIdentity(),
      ...(coAuthor === undefined ? {} : { coAuthor: `${coAuthor.name} <${coAuthor.email}>` }),
    };
  }
}
