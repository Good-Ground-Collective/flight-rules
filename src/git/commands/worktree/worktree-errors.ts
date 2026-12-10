/** `worktree` was run outside a git checkout. */
export class WorktreeRepositoryError extends Error {
  override name = "WorktreeRepositoryError";
}

/** `worktree remove` named a ticket the registry does not hold. */
export class UnknownWorktreeError extends Error {
  override name = "UnknownWorktreeError";

  constructor(ticket: string) {
    super(`no worktree is registered for ${ticket}; see \`flight-rules worktree list\``);
  }
}

/** `worktree remove` refused a worktree that holds work git cannot recover from the remote. */
export class WorktreeHasWorkError extends Error {
  override name = "WorktreeHasWorkError";

  constructor(props: { ticket: string; path: string; reason: string }) {
    super(
      `${props.ticket} was not removed: ${props.path} ${props.reason}. Commit and push it, or park it with \`flight-rules worktree sweep\``,
    );
  }
}

/** `--mission` was not a mission scope followed by its id. */
export class WorktreeMissionError extends Error {
  override name = "WorktreeMissionError";

  constructor(values: string[]) {
    super(`--mission takes an epic or initiative scope followed by its id, got: ${values.join(" ")}`);
  }
}

/** `worktree add` was given `--branch` together with the options that name a new branch, or neither. */
export class WorktreeBranchOptionsError extends Error {
  override name = "WorktreeBranchOptionsError";

  constructor(message: string) {
    super(message);
  }
}
