import type { z } from "zod";
import { type BranchSpec } from "../branch-namer/branch-namer.js";
import { type CommitAttribution } from "./commit-attribution.schema.js";
import { NodeGitExecutorPropsSchema, type CommitSpec, type PushSpec } from "./git-executor.schema.js";
import type { BranchStart, GitExecutor, MergeResult, WorktreeEntry } from "./git-executor.js";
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
    merge(ref: string, attribution?: () => Promise<CommitAttribution>): Promise<MergeResult>;
    continueMerge(attribution?: CommitAttribution): Promise<void>;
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
    /** Resolves and validates the attribution for a merge awaiting its commit; when it is refused the merge is aborted so nothing is left half done. */
    private resolveAttributionOrAbortMerge;
    /** git refuses to start a merge without a committer identity, so a machine with none gets a stand-in; the commit that ends the merge replaces it. */
    private mergeIdentityEnv;
    private mergeInProgress;
    private unmergedPaths;
    private conflictMessage;
    private isDisposableWorktreeBranch;
    private defaultBranch;
    /** Whether a listing command prints anything; a failure (such as no HEAD yet) counts as empty. */
    private lists;
    private succeeds;
    /** Whether `message`, or HEAD's message when it is omitted, already has a Co-authored-by trailer for the same email. */
    private alreadyCredits;
    private coAuthorTrailer;
    private identityEnv;
    private run;
}
