import { z } from 'zod';
import type { ExecFileFn } from './exec-file.js';
import type { UnsentAttachment } from './pull-request-host.js';
declare const GhOwnerAttachmentUploaderPropsSchema: z.ZodObject<{
    repo: z.ZodString;
    execFile: z.ZodCustom<ExecFileFn, ExecFileFn>;
}, z.core.$strip>;
export type GhOwnerAttachmentUploaderProps = z.input<typeof GhOwnerAttachmentUploaderPropsSchema>;
/**
 * Gives an already-opened pull request its attachments with the owner's gh login, because GitHub's upload endpoint
 * rejects installation tokens: the app opens the pull request and only the evidence is sent by the owner.
 */
export declare class GhOwnerAttachmentUploader {
    private readonly repo;
    private readonly execFile;
    private readonly bodyFiles;
    constructor(props: GhOwnerAttachmentUploaderProps);
    /**
     * Sends every attachment in a single `gh pr edit --attach` call, so a failure marks all of them unsent with the
     * same reason. The rendered body is passed again so gh rewrites its `![caption](path)` references to the uploaded
     * URLs. Makes no call when there is nothing to attach.
     */
    upload(number: number, attach: readonly string[], body: string): Promise<UnsentAttachment[]>;
}
export {};
