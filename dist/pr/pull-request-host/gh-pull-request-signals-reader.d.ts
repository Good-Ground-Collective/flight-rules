import { z } from 'zod';
import type { PullRequestSignalsOptions, PullRequestStatus } from './pull-request-signals.schema.js';
type ExecFileFn = (file: string, args: readonly string[]) => Promise<{
    stdout: string;
    stderr: string;
}>;
declare const GhPullRequestSignalsReaderPropsSchema: z.ZodObject<{
    repo: z.ZodString;
    execFile: z.ZodCustom<ExecFileFn, ExecFileFn>;
}, z.core.$strip>;
export type GhPullRequestSignalsReaderProps = z.input<typeof GhPullRequestSignalsReaderPropsSchema>;
/**
 * Reads what decides whether a pull request can merge (state, checks, unresolved threads,
 * mergeability and the reviewer's verdict) for many pull requests in batched GraphQL queries.
 */
export declare class GhPullRequestSignalsReader {
    private readonly repo;
    private readonly owner;
    private readonly name;
    private readonly execFile;
    private readonly codec;
    constructor(props: GhPullRequestSignalsReaderProps);
    /** Signals keyed by pull request number, with the default branch name for callers that filter merged PRs by base. */
    readMany(numbers: readonly number[], options: PullRequestSignalsOptions): Promise<{
        defaultBranch: string | null;
        signals: Map<number, PullRequestStatus>;
    }>;
    readOne(number: number, options: PullRequestSignalsOptions): Promise<PullRequestStatus>;
    private queryBatch;
    private toStatus;
    private toCheck;
    private countUnresolvedThreads;
    private readAllBodies;
    private readVerdict;
    private isReviewer;
}
export {};
