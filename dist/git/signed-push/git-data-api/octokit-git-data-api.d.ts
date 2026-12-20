import type { CreatedCommit, GitDataApi } from "./git-data-api.js";
import { type OctokitGitDataApiProps } from "./octokit-git-data-api.schema.js";
import type { TreeEntry } from "./tree-entry.schema.js";
/**
 * Git Data API calls for one repository, sent one at a time. GitHub throttles
 * content-creating requests, so a 403 or 429 that names a `retry-after` is
 * waited out and the same request sent again.
 */
export declare class OctokitGitDataApi implements GitDataApi {
    private readonly props;
    private readonly octokit;
    private readonly maxAttempts;
    constructor(props: OctokitGitDataApiProps);
    branchHead(branch: string): Promise<string | undefined>;
    createBlob(base64Content: string): Promise<string>;
    createTree(props: {
        baseTree: string | undefined;
        entries: TreeEntry[];
    }): Promise<string>;
    createCommit(props: {
        message: string;
        tree: string;
        parents: string[];
    }): Promise<CreatedCommit>;
    fastForwardBranch(branch: string, sha: string): Promise<void>;
    createBranch(branch: string, sha: string): Promise<void>;
    private moveRef;
    private refPath;
    private send;
    private retryAfterSeconds;
}
