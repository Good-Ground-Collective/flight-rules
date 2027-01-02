export class MissingJiraCredentialError extends Error {
  override name = "MissingJiraCredentialError";
}

export class UnsupportedJiraSignInError extends Error {
  override name = "UnsupportedJiraSignInError";

  constructor() {
    super("Signing in to Jira with an OAuth access token is not supported; use an email and API token");
  }
}
