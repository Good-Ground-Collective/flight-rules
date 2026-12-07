import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { agentArtifactKinds } from "@good-ground-collective/agentic-communication-standards";
import { join } from "node:path";
import { z } from "zod";
import { AtomicMailboxFiles, type MailboxFiles } from "../mailbox-files/mailbox-files.js";

export const ArtifactIndexEntrySchema = z.object({
  version: z.number().int().min(1),
  title: z.string().min(1),
  kind: z.enum(agentArtifactKinds),
});
export type ArtifactIndexEntry = z.infer<typeof ArtifactIndexEntrySchema>;

const ArtifactIndexFileSchema = z.record(z.string(), ArtifactIndexEntrySchema);

const ArtifactIndexTargetSchema = z.object({
  root: z.string().min(1).describe("The mailbox root"),
  sessionId: z.string().min(1),
  artifactId: z.string().min(1),
});
export type ArtifactIndexTarget = z.input<typeof ArtifactIndexTargetSchema>;

export interface ArtifactIndex {
  /** The latest version this session published for the artifact, or undefined when it never did. */
  find(target: ArtifactIndexTarget): ArtifactIndexEntry | undefined;
  record(target: ArtifactIndexTarget & { entry: ArtifactIndexEntry }): void;
}

/**
 * Keeps what a session has published in a dot-file beside its mailbox folders,
 * which readers ignore. It is how `show` raises a version and how `ask` knows
 * an artifact was shown in this session.
 */
export class FileArtifactIndex implements ArtifactIndex {
  private readonly files: MailboxFiles;

  constructor(props: { files?: MailboxFiles } = {}) {
    this.files = props.files ?? new AtomicMailboxFiles();
  }

  find(target: ArtifactIndexTarget): ArtifactIndexEntry | undefined {
    const parsed = ArtifactIndexTargetSchema.parse(target);
    return this.read(parsed)[parsed.artifactId];
  }

  record(target: ArtifactIndexTarget & { entry: ArtifactIndexEntry }): void {
    const parsed = ArtifactIndexTargetSchema.extend({ entry: ArtifactIndexEntrySchema }).parse(target);
    const entries = { ...this.read(parsed), [parsed.artifactId]: parsed.entry };
    this.files.write(this.file(parsed), JSON.stringify(entries, null, 2) + "\n");
  }

  private file(target: { root: string; sessionId: string }): string {
    return join(new SessionMailbox(target).sessionDirectory, ".flight-rules-artifacts.json");
  }

  private read(target: { root: string; sessionId: string }): Record<string, ArtifactIndexEntry> {
    const text = this.files.read(this.file(target));
    if (text === undefined) return {};
    const parsed = ArtifactIndexFileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : {};
  }
}

export const artifactIndex: ArtifactIndex = new FileArtifactIndex();
