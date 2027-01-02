const signInAgain = "Sign in again with `flight-rules auth login jira`.";

/** Raised when there is no saved login: nobody signed in, or they have signed out since. */
export class NoSavedJiraLoginError extends Error {
  override name = "NoSavedJiraLoginError";

  constructor() {
    super("Nobody is signed in to Jira. Sign in with `flight-rules auth login jira`.");
  }
}

/** Raised when Atlassian or the sign-in service no longer accepts the saved login. */
export class EndedJiraLoginError extends Error {
  override name = "EndedJiraLoginError";

  constructor() {
    super(`The Jira login has ended. ${signInAgain}`);
  }
}

/** Raised when the service is down or busy and no access token still works. The login is kept. */
export class UnavailableJiraSignInServiceError extends Error {
  override name = "UnavailableJiraSignInServiceError";

  constructor() {
    super("The Jira sign-in service could not renew the login. The login is kept; try again in a little while.");
  }
}

/** Raised when another login was saved during a renewal and it has no access token that works. */
export class ChangedJiraLoginError extends Error {
  override name = "ChangedJiraLoginError";

  constructor() {
    super("The Jira login changed while it was being renewed. Try again.");
  }
}

/** Raised when the saved login names a service that it would not be safe to send it to. */
export class UntrustedSignInServiceError extends Error {
  override name = "UntrustedSignInServiceError";

  constructor() {
    super(`The Jira login names a sign-in service whose address is not https, so it was not sent. ${signInAgain}`);
  }
}
