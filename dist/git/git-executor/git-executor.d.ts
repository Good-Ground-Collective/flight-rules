import { z } from "zod";
import { type BranchSpec } from "../branch-namer/branch-namer.js";
export type { BranchSpec } from "../branch-namer/branch-namer.js";
export { MergeConflictError, NoMergeInProgressError } from "./merge-errors.js";
export { MissingBranchError } from "./missing-branch-error.js";
type ExecFileFn = (file: string, args: readonly string[], options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
}) => Promise<{
    stdout: string;
    stderr: string;
}>;
declare const NodeGitExecutorPropsSchema: z.ZodObject<{
    cwd: z.ZodOptional<z.ZodString>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    execFile: z.ZodOptional<z.ZodCustom<ExecFileFn, ExecFileFn>>;
}, z.core.$strip>;
/** Where a branch started: a new branch, or a disposable worktree branch renamed in place. */
export interface BranchStart {
    branch: string;
    renamedFrom: string | null;
}
export declare const PushSpecSchema: z.ZodObject<{
    branch: z.ZodString;
    remote: z.ZodDefault<z.ZodString>;
    setUpstream: z.ZodDefault<z.ZodBoolean>;
    force: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type PushSpec = z.input<typeof PushSpecSchema>;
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
export declare const CommitSpecSchema: z.ZodObject<{
    message: z.ZodOptional<z.ZodString>;
    files: z.ZodDefault<z.ZodArray<z.ZodString>>;
    all: z.ZodDefault<z.ZodBoolean>;
    amend: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type CommitSpec = z.input<typeof CommitSpecSchema>;
export interface GitExecutor {
    /**
     * Stages `files`. A path that exists only in HEAD is a deletion `git rm`
     * already staged, so it is skipped rather than handed to `git add`; a path
     * that matches nothing in HEAD, the index or the working tree throws.
     */
    stage(files: string[]): Promise<void>;
    /**
     * Restricted to `files` when given: anything else in the index is left behind.
     * `all` also commits tracked modifications and deletions; `amend` rewrites
     * HEAD, reusing its message when `message` is omitted. Files are passed with
     * `--only` so the commit takes exactly those paths. The commit uses
     * `--cleanup=whitespace` so a configured `commit.cleanup=strip` cannot eat
     * markdown `#` lines, which git would otherwise also strip from a reused
     * `--no-edit` message.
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
    /** Merges `ref` into the current branch with git's default message; throws `MergeConflictError` when it stops on conflicts. */
    merge(ref: string): Promise<MergeResult>;
    /** Commits a conflicted merge once every path is resolved and staged. Runs bare `commit --no-edit` so the MERGE_MSG git prepared is kept (`commit()` would override it with `-m`). */
    continueMerge(): Promise<void>;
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
export declare class NodeGitExecutor implements GitExecutor {
    private readonly execFile;
    private readonly cwd;
    private readonly env;
    constructor(props?: z.input<typeof NodeGitExecutorPropsSchema>);
    stage(files: string[]): Promise<void>;
    commit(spec: CommitSpec): Promise<void>;
    getHeadMessage(): Promise<string>;
    amendSafety(): Promise<string | undefined>;
    getCommitSha(): Promise<string>;
    checkout(spec: BranchSpec, from?: string): Promise<string>;
    startBranch(spec: BranchSpec, from?: string): Promise<BranchStart>;
    abandonBranch(branch: string, returnTo: string): Promise<void>;
    getCurrentBranch(): Promise<string>;
    push(spec: PushSpec): Promise<void>;
    merge(ref: string): Promise<MergeResult>;
    continueMerge(): Promise<void>;
    fetch(remote: string, ref: string): Promise<void>;
    worktreeAdd(path: string, branch: string, from: string): Promise<void>;
    worktreeCheckout(path: string, branch: string): Promise<void>;
    worktreeRemove(path: string): Promise<void>;
    worktreePrune(): Promise<void>;
    worktreeList(): Promise<WorktreeEntry[]>;
    isClean(cwd: string): Promise<boolean>;
    unpushedCommits(cwd: string, base: string): Promise<number>;
    changedPaths(cwd: string): Promise<string[]>;
    isIgnored(path: string): Promise<boolean>;
    private mergeInProgress;
    private unmergedPaths;
    private conflictMessage;
    private isDisposableWorktreeBranch;
    private defaultBranch;
    /** Whether a listing command prints anything; a failure (such as no HEAD yet) counts as empty. */
    private lists;
    private succeeds;
    private run;
}
