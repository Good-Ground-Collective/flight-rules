import type { TreeEntry } from "./tree-entry.schema.js";
/** A commit GitHub created, and whether GitHub signed it. */
export interface CreatedCommit {
    sha: string;
    verified: boolean;
    reason: string;
}
/** The writes and reads of one repository's Git Data API a signed push needs. */
export interface GitDataApi {
    /** The commit `branch` points at on GitHub, or `undefined` when the branch does not exist there. */
    branchHead(branch: string): Promise<string | undefined>;
    createBlob(base64Content: string): Promise<string>;
    /** Returns the SHA of the tree GitHub built from `entries` laid over `baseTree`. */
    createTree(props: {
        baseTree: string | undefined;
        entries: TreeEntry[];
    }): Promise<string>;
    /** Sends no author, committer or signature, so GitHub signs the commit as the app. */
    createCommit(props: {
        message: string;
        tree: string;
        parents: string[];
    }): Promise<CreatedCommit>;
    /** Fast-forwards `branch` to `sha`; throws `SignedPushNotFastForwardError` when GitHub refuses. */
    fastForwardBranch(branch: string, sha: string): Promise<void>;
    /** Throws `SignedPushNotFastForwardError` when GitHub refuses. */
    createBranch(branch: string, sha: string): Promise<void>;
}
