export class MissingJiraCredentialError extends Error {
  override name = "MissingJiraCredentialError";
}

export class UnusableJiraAccessTokenError extends Error {
  override name = "UnusableJiraAccessTokenError";

  constructor() {
    super("The Jira OAuth token is not a single run of printable characters, so it was not sent");
  }
}

export class ConfluenceSignInUnsupportedError extends Error {
  override name = "ConfluenceSignInUnsupportedError";

  constructor() {
    super(
      "Confluence is not supported with a Jira OAuth token yet; unset JIRA_OAUTH_TOKEN_FILE and JIRA_OAUTH_TOKEN, then sign in with an API token",
    );
  }
}

export class UnlistedJiraCredentialError extends Error {
  override name = "UnlistedJiraCredentialError";

  constructor() {
    super("Jira sign-in is incomplete, but no missing setting is listed");
  }
}

export type JiraTokenFileProblem =
  | "is missing or cannot be read"
  | "is empty"
  | "does not hold a single value of printable characters";

/** No message may carry the file's path or content. */
export class UnusableJiraTokenFileError extends Error {
  override name = "UnusableJiraTokenFileError";

  constructor(problem: JiraTokenFileProblem) {
    super(`The Jira OAuth token file named by JIRA_OAUTH_TOKEN_FILE ${problem}`);
  }
}

export class JiraTokenFileModeError extends Error {
  override name = "JiraTokenFileModeError";

  constructor(mode: number) {
    super(
      `The Jira OAuth token file named by JIRA_OAUTH_TOKEN_FILE has mode ${mode.toString(8).padStart(3, "0")}, which lets other users access it`,
    );
  }
}
