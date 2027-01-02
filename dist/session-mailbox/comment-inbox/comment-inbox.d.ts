import { type ArtifactComment } from "@good-ground-collective/agentic-communication-standards";
import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
declare const CommentTargetSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
}, z.core.$strip>;
declare const MarkHandledPropsSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
    commentId: z.ZodString;
}, z.core.$strip>;
export type MarkHandledProps = z.input<typeof MarkHandledPropsSchema>;
export type ListCommentsProps = z.input<typeof CommentTargetSchema>;
export interface SkippedComment {
    file: string;
    reason: string;
}
export interface CommentListing {
    comments: ArtifactComment[];
    skipped: SkippedComment[];
}
export interface CommentInbox {
    /** Every readable comment in the session inbox, oldest first, with the files that were skipped. */
    list(props: ListCommentsProps): CommentListing;
    /** Deletes the comment's inbox file so it is never listed again; a comment already gone is not an error. */
    markHandled(props: MarkHandledProps): void;
}
/**
 * Reads the `artifact.comment` files Dash delivers to the session inbox.
 * Deleting a comment's file is what marks it handled, so a comment stays
 * listed until a skill has republished the artifact and says so.
 */
export declare class MailboxCommentInbox implements CommentInbox {
    private readonly files;
    constructor(props?: {
        files?: AtomicFiles;
    });
    list(props: ListCommentsProps): CommentListing;
    markHandled(props: MarkHandledProps): void;
    private commentFileNames;
}
export {};
