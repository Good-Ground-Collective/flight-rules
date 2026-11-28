/** A merge stopped on conflicts, or `--continue` was asked for while paths are still unresolved. */
export class MergeConflictError extends Error {
  override name = "MergeConflictError";
}

/** `--continue` was asked for but no merge is waiting to be finished. */
export class NoMergeInProgressError extends Error {
  override name = "NoMergeInProgressError";

  constructor() {
    super("no merge in progress");
  }
}

/** A merge was asked for while HEAD points at a commit rather than a branch. */
export class DetachedHeadMergeError extends Error {
  override name = "DetachedHeadMergeError";

  constructor() {
    super("cannot merge into a detached HEAD — check out a branch first");
  }
}
