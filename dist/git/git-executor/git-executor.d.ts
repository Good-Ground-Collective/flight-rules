import type { BranchSpec } from "../branch-namer/branch-namer.js";
export type { BranchSpec } from "../branch-namer/branch-namer.js";
export { MergeConflictError, NoMergeInProgressError } from "./merge-errors.js";
export { MissingBranchError } from "./missing-branch-error.js";
import type { CommitAttribution } from "./commit-attribution.schema.js";
import type { CommitSpec, PushSpec } from "./git-executor.schema.js";
export { CommitSpecSchema, PushSpecSchema, type CommitSpec, type PushSpec } from "./git-executor.schema.js";
export { NodeGitExecutor } from "./node-git-executor.js";
/** Where a branch started: a new branch, or a disposable worktree branch renamed in place. */
export interface BranchStart {
    branch: string;
    renamedFrom: string | null;
}
/** A working tree git knows about: the main checkout or a linked worktree. */
export interface WorktreeEntry {
    path: string;
    branch: string | null;
    head: string;
}
/** What a merge did to the current branch. */
export interface MergeResult {
    fastForward: boolean;
    upToDate: boolean;
}
export interface GitExecutor {
    /**
     * Stages `files`. A path that exists only in HEAD is a deletion `git rm`
     * already staged, so it is skipped rather than handed to `git add`; a path
     * that matches nothing in HEAD, the index or the working tree throws.
     */
    stage(files: string[]): Promise<void>;
    /**
     * Restricted to `files` when given: anything else in the index is left
     * behind. `all` also commits tracked modifications and deletions; `amend`
     * rewrites HEAD, reusing its message when `message` is omitted.
     *
     * With an `identity`, an amend also resets the author so the identity takes
     * effect. A `coAuthor` is added as a Co-authored-by trailer unless the
     * message already credits that email, so an amend that hands a commit to the
     * bot keeps the owner's credit.
     *
     * Files are passed with `--only` so the commit takes exactly those paths.
     * The commit uses `--cleanup=whitespace` so a configured
     * `commit.cleanup=strip` cannot eat markdown `#` lines, which git would
     * otherwise also strip from a reused `--no-edit` message.
     */
    commit(spec: CommitSpec): Promise<void>;
    getHeadMessage(): Promise<string>;
    /** Why HEAD must not be amended (missing, a merge, or already on a remote), or `undefined` when it is safe. */
    amendSafety(): Promise<string | undefined>;
    getCommitSha(): Promise<string>;
    checkout(spec: BranchSpec, from?: string): Promise<string>;
    /**
     * Like `checkout`, but in a linked worktree whose current branch is
     * disposable (no upstream, no commits of its own, not the default branch,
     * and at `from` when one is given) it renames that branch instead of
     * stacking a second branch on it.
     */
    startBranch(spec: BranchSpec, from?: string): Promise<BranchStart>;
    /**
     * Undoes `checkout` of a branch that gained no commits: returns to
     * `returnTo` (a detached HEAD when it is `HEAD`) and deletes `branch`.
     * Working tree and index changes stay where they were.
     */
    abandonBranch(branch: string, returnTo: string): Promise<void>;
    getCurrentBranch(): Promise<string>;
    push(spec: PushSpec): Promise<void>;
    /**
     * Merges `ref` into the current branch with git's default message; throws `MergeConflictError` when it stops on conflicts.
     * The merge runs with --no-commit and needs no identity. Whether a merge commit is pending is read from the outcome
     * (MERGE_HEAD exists), so merge.ff=false and --no-ff branch options are covered. Only then is `attribution` called,
     * and the commit made with the identity and co-author trailer; if the attribution is refused the merge is aborted.
     * A fast-forward, even onto a merge commit someone else made, or an up-to-date merge never resolves an identity and
     * is never rewritten.
     */
    merge(ref: string, attribution?: () => Promise<CommitAttribution>): Promise<MergeResult>;
    /** Commits a conflicted merge once every path is resolved and staged. Runs bare `commit --no-edit` so the MERGE_MSG git prepared is kept (`commit()` would override it with `-m`). */
    continueMerge(attribution?: CommitAttribution): Promise<void>;
    /** Fetches `ref` from `remote`, updating its remote-tracking branch. */
    fetch(remote: string, ref: string): Promise<void>;
    /**
     * Opens `branch` in a new worktree at `path`. A branch that already exists
     * locally is checked out as it is. A branch that exists only on `origin` is
     * checked out tracking `origin/<branch>`, so remediation resumes the pushed
     * work. Otherwise the branch is created at `from` without tracking it, so
     * the first push sets the upstream.
     */
    worktreeAdd(path: string, branch: string, from: string): Promise<void>;
    /**
     * Opens the existing `branch` in a new worktree at `path`: the local branch
     * when there is one, otherwise `origin/<branch>` with tracking. Never creates
     * a branch from anywhere else; throws `MissingBranchError` when the branch
     * exists neither locally nor on `origin`, before touching the worktrees.
     */
    worktreeCheckout(path: string, branch: string): Promise<void>;
    /** Removes the worktree at `path`; never forces, so git refuses a worktree with local changes. */
    worktreeRemove(path: string): Promise<void>;
    /** Forgets worktrees whose directory no longer exists. */
    worktreePrune(): Promise<void>;
    worktreeList(): Promise<WorktreeEntry[]>;
    /** Whether the working tree at `cwd` has no modified, staged or untracked files. */
    isClean(cwd: string): Promise<boolean>;
    /** Commits at `cwd` that no upstream holds; with no upstream, commits not on `origin/<base>`. */
    unpushedCommits(cwd: string, base: string): Promise<number>;
    /** Every path at `cwd` with a staged, unstaged or untracked change, untracked files listed one by one; a rename lists both its paths. */
    changedPaths(cwd: string): Promise<string[]>;
    /** Whether git ignores `path`, judged by ignore rules alone so a tracked path still counts. */
    isIgnored(path: string): Promise<boolean>;
}
