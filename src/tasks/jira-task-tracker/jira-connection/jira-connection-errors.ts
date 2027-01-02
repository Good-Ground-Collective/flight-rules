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

export class JiraSiteNotInLoginError extends Error {
  override name = "JiraSiteNotInLoginError";

  constructor(props: { host: string; covered: string[] }) {
    super(
      `The saved Jira login does not cover the configured site ${props.host}; it covers ${props.covered.join(", ")}. Run \`flight-rules auth login jira\` and approve the configured site, or correct jiraHost (or JIRA_HOST).`,
    );
  }
}

export class UnapprovedConfluenceError extends Error {
  override name = "UnapprovedConfluenceError";

  constructor() {
    super(
      "The saved Jira login was not approved for Confluence, so nothing was sent to it. Run `flight-rules auth login jira` again and approve Confluence.",
    );
  }
}
