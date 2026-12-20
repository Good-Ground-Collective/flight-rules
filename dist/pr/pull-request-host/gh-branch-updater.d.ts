import { z } from 'zod';
import type { ExecFileFn } from './exec-file.js';
import type { UpdateBranchResult } from './pull-request-host.js';
declare const GhBranchUpdaterPropsSchema: z.ZodObject<{
    repo: z.ZodString;
    execFile: z.ZodCustom<ExecFileFn, ExecFileFn>;
}, z.core.$strip>;
export type GhBranchUpdaterProps = z.input<typeof GhBranchUpdaterPropsSchema>;
/**
 * Asks GitHub to merge the base branch into a pull request's branch, pinned to the head the caller read. A 422 (the
 * head moved, or the merge conflicts) is reported as a rejection; any other failure is thrown.
 */
export declare class GhBranchUpdater {
    private readonly repo;
    private readonly execFile;
    constructor(props: GhBranchUpdaterProps);
    update(number: number, expectedHeadSha: string): Promise<UpdateBranchResult>;
    private readMessage;
}
export {};
