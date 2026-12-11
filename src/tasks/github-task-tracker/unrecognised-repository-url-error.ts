export class UnrecognisedRepositoryUrlError extends Error {
  override name = "UnrecognisedRepositoryUrlError";

  constructor(public readonly repositoryUrl: string | undefined) {
    super(`"${String(repositoryUrl)}" is not a GitHub repository URL: expected https://api.github.com/repos/<owner>/<repo>`);
  }
}
