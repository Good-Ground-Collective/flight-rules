export class InvalidIssueRefError extends Error {
  override name = "InvalidIssueRefError";

  constructor(public readonly id: string) {
    super(`"${id}" is not a GitHub issue id: expected n, #n or owner/repo#n`);
  }
}
