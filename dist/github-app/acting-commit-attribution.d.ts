import type { CommitAttribution } from "../git/git-executor/commit-attribution.schema.js";
import { type ActingCommitAttributionProps } from "./acting-commit-attribution.schema.js";
/**
 * What a commit made as the acting identity needs: the app commits as its bot
 * user and credits the configured co-author; the owner commits as git config
 * says and credits nobody.
 */
export declare class ActingCommitAttribution {
    private readonly getIdentity;
    constructor(props: ActingCommitAttributionProps);
    resolve(): Promise<CommitAttribution>;
}
