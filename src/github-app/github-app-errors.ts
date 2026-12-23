/** Base of every GitHub App error. No message may carry a token, a JWT or key contents. */
export class GitHubAppError extends Error {
  override name = "GitHubAppError";
}

export class KeyFileModeError extends GitHubAppError {
  override name = "KeyFileModeError";
  readonly path: string;

  constructor(props: { path: string; reason: string }) {
    super(`GitHub App private key ${props.path} ${props.reason}; run: chmod 600 ${props.path}`);
    this.path = props.path;
  }
}

export class KeyFileMissingError extends GitHubAppError {
  override name = "KeyFileMissingError";
  readonly path: string;

  constructor(path: string) {
    super(`GitHub App private key ${path} does not exist or cannot be read`);
    this.path = path;
  }
}

export class AppNotInstalledError extends GitHubAppError {
  override name = "AppNotInstalledError";

  constructor(repo: string) {
    super(`The GitHub App is not installed on ${repo}`);
  }
}

export class TokenMintError extends GitHubAppError {
  override name = "TokenMintError";
  readonly status: number | undefined;

  constructor(props: { repo: string; status: number | undefined; cause?: unknown }) {
    const http = props.status === undefined ? "" : ` (HTTP ${props.status})`;
    super(`Could not mint a GitHub App installation token for ${props.repo}${http}`, { cause: props.cause });
    this.status = props.status;
  }
}

export class MissingAppSlugError extends GitHubAppError {
  override name = "MissingAppSlugError";

  constructor() {
    super("The GitHub App slug is unknown; set githubAppSlug in config or FLIGHT_RULES_GITHUB_APP_SLUG in the environment");
  }
}

export class UnusableTokenFileError extends GitHubAppError {
  override name = "UnusableTokenFileError";

  constructor(reason: string) {
    super(`The installation token file named by FLIGHT_RULES_GITHUB_APP_TOKEN_FILE ${reason}`);
  }
}

export class TokenFileModeError extends GitHubAppError {
  override name = "TokenFileModeError";

  constructor(mode: number) {
    super(
      `The installation token file named by FLIGHT_RULES_GITHUB_APP_TOKEN_FILE has mode ${mode.toString(8).padStart(3, "0")}, which lets other users access it`,
    );
  }
}

export class IncompleteAppConfigError extends GitHubAppError {
  override name = "IncompleteAppConfigError";

  constructor(missing: readonly string[]) {
    super(`GitHub App identity is partly configured; also set ${missing.join(", ")}`);
  }
}

export class InvalidRepositoryError extends GitHubAppError {
  override name = "InvalidRepositoryError";

  constructor(props: { repo: string; reason: string }) {
    super(`Invalid repository "${props.repo}": ${props.reason}`);
  }
}
