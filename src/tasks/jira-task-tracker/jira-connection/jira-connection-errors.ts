export class MissingJiraCredentialError extends Error {
  override name = "MissingJiraCredentialError";
}

export class UnlistedJiraCredentialError extends Error {
  override name = "UnlistedJiraCredentialError";

  constructor() {
    super("Jira sign-in is incomplete, but no missing setting is listed");
  }
}
