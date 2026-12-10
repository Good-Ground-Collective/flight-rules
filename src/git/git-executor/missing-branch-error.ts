/** A branch to check out exists neither locally nor on `origin`. */
export class MissingBranchError extends Error {
  override name = "MissingBranchError";

  constructor(branch: string) {
    super(`branch ${branch} exists neither locally nor on origin; \`--branch\` only checks out an existing branch`);
  }
}
