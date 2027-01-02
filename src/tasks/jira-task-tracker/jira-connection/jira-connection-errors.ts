export class MissingJiraCredentialError extends Error {
  override name = "MissingJiraCredentialError";
}

export class UnusableJiraAccessTokenError extends Error {
  override name = "UnusableJiraAccessTokenError";

  constructor() {
    super("The Jira OAuth token is not a single run of printable characters, so it was not sent");
  }
}

export class UnlistedJiraCredentialError extends Error {
  override name = "UnlistedJiraCredentialError";

  constructor() {
    super("Jira sign-in is incomplete, but no missing setting is listed");
  }
}
