/** None of these messages may carry a token, a JWT or key contents. */
export class KeyFileModeError extends Error {
  override name = "KeyFileModeError";

  constructor(props: { path: string; reason: string }) {
    super(`GitHub App private key ${props.path} ${props.reason}; run: chmod 600 ${props.path}`);
  }
}

export class KeyFileMissingError extends Error {
  override name = "KeyFileMissingError";

  constructor(path: string) {
    super(`GitHub App private key ${path} does not exist or cannot be read`);
  }
}

export class AppNotInstalledError extends Error {
  override name = "AppNotInstalledError";

  constructor(repo: string) {
    super(`The GitHub App is not installed on ${repo}`);
  }
}

export class TokenMintError extends Error {
  override name = "TokenMintError";

  constructor(props: { repo: string; status: number | undefined }) {
    const http = props.status === undefined ? "" : ` (HTTP ${props.status})`;
    super(`Could not mint a GitHub App installation token for ${props.repo}${http}`);
  }
}

export class MissingAppSlugError extends Error {
  override name = "MissingAppSlugError";

  constructor() {
    super("The GitHub App slug is unknown; set githubAppSlug in config or FLIGHT_RULES_GITHUB_APP_SLUG in the environment");
  }
}

export class IncompleteAppConfigError extends Error {
  override name = "IncompleteAppConfigError";

  constructor(missing: readonly string[]) {
    super(`GitHub App identity is partly configured; also set ${missing.join(", ")}`);
  }
}
