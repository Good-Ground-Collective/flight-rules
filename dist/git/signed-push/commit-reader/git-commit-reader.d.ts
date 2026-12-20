import type { TreeChange } from "./tree-change.schema.js";
/** A commit in the range being pushed, with the parents it has locally. */
export interface RangeCommit {
    sha: string;
    parents: string[];
}
/** Reads the local repository for a signed push and moves the local branch afterwards. */
export interface GitCommitReader {
    /** The `owner/name` the remote's configured URL points at. */
    repositoryOf(remote: string): Promise<{
        owner: string;
        name: string;
    }>;
    headSha(): Promise<string>;
    /** Fetches the branch into its remote-tracking ref so its commits exist locally. */
    fetchBranch(remote: string, branch: string): Promise<void>;
    isAncestor(ancestor: string, descendant: string): Promise<boolean>;
    /** Commits `HEAD` has that `remoteHead` lacks, or, with no `remoteHead`, that no branch of `remote` holds; oldest first, parents before children. */
    commitRange(props: {
        remote: string;
        remoteHead: string | undefined;
    }): Promise<RangeCommit[]>;
    authorEmail(commit: string): Promise<string>;
    treeOf(commit: string): Promise<string>;
    /** Paths `commit` changes against `firstParent`, or against the empty tree when it is a root commit. */
    changesOf(props: {
        commit: string;
        firstParent: string | undefined;
    }): Promise<TreeChange[]>;
    blobSize(sha: string): Promise<number>;
    blobContent(sha: string): Promise<Buffer>;
    /** The commit message exactly as stored, without the headers. */
    messageOf(commit: string): Promise<string>;
    /** Points `refs/heads/<branch>` at `next` only while it is still at `previous`; returns false when it moved. */
    resetBranch(props: {
        branch: string;
        next: string;
        previous: string;
    }): Promise<boolean>;
    setUpstream(props: {
        remote: string;
        branch: string;
    }): Promise<void>;
}
