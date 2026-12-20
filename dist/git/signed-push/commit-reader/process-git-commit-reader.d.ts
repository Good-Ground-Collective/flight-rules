import type { GitCommitReader, RangeCommit } from "./git-commit-reader.js";
import { type ProcessGitCommitReaderProps } from "./process-git-commit-reader.schema.js";
import type { TreeChange } from "./tree-change.schema.js";
/** Reads commits by running git in the launch checkout. */
export declare class ProcessGitCommitReader implements GitCommitReader {
    private readonly props;
    private readonly execFile;
    private readonly maxBufferBytes;
    constructor(props: ProcessGitCommitReaderProps);
    repositoryOf(remote: string): Promise<{
        owner: string;
        name: string;
    }>;
    headSha(): Promise<string>;
    fetchBranch(remote: string, branch: string): Promise<void>;
    isAncestor(ancestor: string, descendant: string): Promise<boolean>;
    commitRange(props: {
        remote: string;
        remoteHead: string | undefined;
    }): Promise<RangeCommit[]>;
    authorEmail(commit: string): Promise<string>;
    treeOf(commit: string): Promise<string>;
    changesOf(props: {
        commit: string;
        firstParent: string | undefined;
    }): Promise<TreeChange[]>;
    blobSize(sha: string): Promise<number>;
    blobContent(sha: string): Promise<Buffer>;
    messageOf(commit: string): Promise<string>;
    resetBranch(props: {
        branch: string;
        next: string;
        previous: string;
    }): Promise<boolean>;
    setUpstream(props: {
        remote: string;
        branch: string;
    }): Promise<void>;
    private text;
    private run;
}
