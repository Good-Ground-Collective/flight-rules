import { z } from "zod";
import { type BranchSpec } from "../branch-namer/branch-namer.js";
export type { BranchSpec } from "../branch-namer/branch-namer.js";
export { MergeConflictError, NoMergeInProgressError } from "./merge-errors.js";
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
    getCurrentBranch(): Promise<string>;
    push(spec: PushSpec): Promise<void>;
    /** Merges `ref` into the current branch with git's default message; throws `MergeConflictError` when it stops on conflicts. */
    merge(ref: string): Promise<MergeResult>;
    /** Commits a conflicted merge once every path is resolved and staged. Runs bare `commit --no-edit` so the MERGE_MSG git prepared is kept (`commit()` would override it with `-m`). */
    continueMerge(): Promise<void>;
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
    getCurrentBranch(): Promise<string>;
    push(spec: PushSpec): Promise<void>;
    merge(ref: string): Promise<MergeResult>;
    continueMerge(): Promise<void>;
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
