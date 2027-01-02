/** Raised when there is no token to use: the gh login is missing, or must not be asked for. */
export class GitHubLoginUnavailableError extends Error {
  override name = "GitHubLoginUnavailableError";

  constructor(props: { reason: string }) {
    super(`No GitHub token: ${props.reason}. Set GITHUB_TOKEN, or sign in with "gh auth login".`);
  }
}
