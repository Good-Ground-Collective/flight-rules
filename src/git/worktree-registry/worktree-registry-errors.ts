/** A worktree was recorded or looked up outside a git repository, so there is no registry to use. */
export class WorktreeRegistryRepositoryError extends Error {
  override name = "WorktreeRegistryRepositoryError";

  constructor(props: { cwd: string; cause?: unknown }) {
    super(`no worktree registry: ${props.cwd} is not inside a git repository with a main checkout`, { cause: props.cause });
  }
}

/** The registry file exists but is not a valid registry. */
export class WorktreeRegistryCorruptError extends Error {
  override name = "WorktreeRegistryCorruptError";

  constructor(props: { file: string; cause?: unknown }) {
    super(`the worktree registry ${props.file} is unreadable; fix or delete it`, { cause: props.cause });
  }
}

/** The registry already holds as many worktrees as it keeps. */
export class WorktreeRegistryFullError extends Error {
  override name = "WorktreeRegistryFullError";

  constructor(limit: number) {
    super(`the worktree registry holds ${limit} worktrees; remove some with \`flight-rules worktree remove <ticket>\``);
  }
}

/** The registry lock stayed held by another process past the wait limit. */
export class WorktreeRegistryLockError extends Error {
  override name = "WorktreeRegistryLockError";

  constructor(props: { lock: string; timeoutMs: number }) {
    super(`timed out after ${props.timeoutMs} ms waiting for the worktree registry lock ${props.lock}; another worktree command may be running. Remove the file if it is stale`);
  }
}
