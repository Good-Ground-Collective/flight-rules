/** What to do about each setting that keeps the gh login from being asked. */
const refusalRemedies = {
  GH_TOKEN: "Set GITHUB_TOKEN, or unset GH_TOKEN.",
  GITHUB_TOKEN: "Set GITHUB_TOKEN to a token, or unset it.",
  FLIGHT_RULES_GH_LOGIN: "Set GITHUB_TOKEN, or unset FLIGHT_RULES_GH_LOGIN.",
};

export type GhLoginRefusingSetting = keyof typeof refusalRemedies;

/** Raised when there is no token to use: the gh login is missing, or must not be asked for. */
export class GitHubLoginUnavailableError extends Error {
  override name = "GitHubLoginUnavailableError";

  constructor(props: { reason: string; refusedBy?: GhLoginRefusingSetting }) {
    const remedy =
      props.refusedBy === undefined
        ? 'Set GITHUB_TOKEN, or sign in with "gh auth login".'
        : refusalRemedies[props.refusedBy];
    super(`No GitHub token: ${props.reason}. ${remedy}`);
  }
}
