import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { artifactComment, type ArtifactComment } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
import { LocalAtomicFiles } from "../../shared/atomic-files/local-atomic-files.js";

const CommentTargetSchema = z.object({
  root: z.string().min(1).describe("The mailbox root"),
  sessionId: z.string().min(1),
});

const MarkHandledPropsSchema = CommentTargetSchema.extend({
  commentId: z.string().regex(/^[\w-]+$/, "A comment id holds only letters, digits, `_` and `-`"),
});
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

const commentFileName = /^[\w-]+\.comment\.json$/;

const CommentFileSchema = z
  .string()
  .transform((raw, context) => {
    try {
      return JSON.parse(raw);
    } catch {
      context.addIssue({ code: "custom", message: "not valid JSON" });
      return z.NEVER;
    }
  })
  .pipe(artifactComment.schema);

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
export class MailboxCommentInbox implements CommentInbox {
  private readonly files: AtomicFiles;

  constructor(props: { files?: AtomicFiles } = {}) {
    this.files = props.files ?? new LocalAtomicFiles();
  }

  list(props: ListCommentsProps): CommentListing {
    const parsed = CommentTargetSchema.parse(props);
    const mailbox = new SessionMailbox(parsed);
    const comments: ArtifactComment[] = [];
    const skipped: SkippedComment[] = [];

    for (const name of this.commentFileNames(mailbox.inboxDirectory)) {
      const path = join(mailbox.inboxDirectory, name);
      const raw = this.files.read(path);
      if (raw === undefined) continue;
      const envelope = CommentFileSchema.safeParse(raw);
      if (!envelope.success) {
        skipped.push({ file: path, reason: envelope.error.issues.map((issue) => issue.message).join("; ") });
      } else if (basename(mailbox.commentFile(envelope.data.id)) !== name) {
        skipped.push({ file: path, reason: `file name does not match the comment id ${envelope.data.id}` });
      } else {
        comments.push(envelope.data);
      }
    }

    comments.sort((first, second) => first.emittedAt.localeCompare(second.emittedAt));
    return { comments, skipped };
  }

  markHandled(props: MarkHandledProps): void {
    const parsed = MarkHandledPropsSchema.parse(props);
    const mailbox = new SessionMailbox({ root: parsed.root, sessionId: parsed.sessionId });
    this.files.remove(mailbox.commentFile(parsed.commentId));
  }

  private commentFileNames(inboxDirectory: string): string[] {
    try {
      return readdirSync(inboxDirectory).filter((name) => commentFileName.test(name));
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }
}
