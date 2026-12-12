import { z } from 'zod';
import type { ExecFileFn } from './exec-file.js';
import type { RerunReview, RerunReviewOptions } from './pull-request-host.js';
declare const GhReviewerRunRerunnerPropsSchema: z.ZodObject<{
    repo: z.ZodString;
    execFile: z.ZodCustom<ExecFileFn, ExecFileFn>;
}, z.core.$strip>;
export type GhReviewerRunRerunnerProps = z.input<typeof GhReviewerRunRerunnerPropsSchema>;
/**
 * Re-runs the Actions run behind the reviewer's check on a pull request head and reports the attempt it started. Several
 * runs that carry the same reviewer check names re-run the newest; runs with different sets of names are ambiguous.
 */
export declare class GhReviewerRunRerunner {
    private readonly repo;
    private readonly execFile;
    private readonly reviewerChecks;
    constructor(props: GhReviewerRunRerunnerProps);
    rerun(number: number, options: RerunReviewOptions): Promise<RerunReview>;
}
export {};
