export class RepositoriesInFileScopeError extends Error {
  override name = "RepositoriesInFileScopeError";

  constructor(path: string) {
    super(
      `The repositories map cannot be stored in the markdown config file (${path}); use --scope user, project or local`,
    );
  }
}

export class RepositoryEntryFormatError extends Error {
  override name = "RepositoryEntryFormatError";

  constructor(item: string) {
    super(`Invalid repositories entry "${item}" — expected owner/repo=path`);
  }
}

export class PrivateKeyPathInProjectScopeError extends Error {
  override name = "PrivateKeyPathInProjectScopeError";

  constructor(path?: string) {
    super(
      path === undefined
        ? "githubAppPrivateKeyPath cannot be set in project scope because project config is committed; use --scope user"
        : `githubAppPrivateKeyPath is in the committed project settings ${path}; remove it there and set it with --scope user`,
    );
  }
}
