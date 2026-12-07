import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { agentArtifactKinds } from "@good-ground-collective/agentic-communication-standards";
import { join } from "node:path";
import { z } from "zod";
import { ArtifactIndexError } from "../errors.js";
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

const IndexLocationSchema = z.object({ root: z.string().min(1), sessionId: z.string().min(1) });
export type ArtifactIndexLocation = z.input<typeof IndexLocationSchema>;

const LockPropsSchema = z.object({
  files: z.custom<MailboxFiles>().optional(),
  sleep: z.custom<(ms: number) => void>().default(() => (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)),
  retryMs: z.number().int().min(1).default(25),
  timeoutMs: z.number().int().min(1).default(10_000).describe("How long to wait for the lock before failing"),
  staleMs: z.number().int().min(1).default(30_000).describe("A lock older than this is taken to be left by a dead process"),
});

export interface ArtifactIndex {
  /**
   * Runs the action while holding the session's index lock, so a read of the
   * index and the record that follows it are one step across processes.
   */
  exclusive<T>(location: ArtifactIndexLocation, action: () => T): T;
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
  private readonly sleep: (ms: number) => void;
  private readonly retryMs: number;
  private readonly timeoutMs: number;
  private readonly staleMs: number;

  constructor(props: z.input<typeof LockPropsSchema> = {}) {
    const parsed = LockPropsSchema.parse(props);
    this.files = parsed.files ?? new AtomicMailboxFiles();
    this.sleep = parsed.sleep;
    this.retryMs = parsed.retryMs;
    this.timeoutMs = parsed.timeoutMs;
    this.staleMs = parsed.staleMs;
  }

  exclusive<T>(location: ArtifactIndexLocation, action: () => T): T {
    const lock = `${this.file(IndexLocationSchema.parse(location))}.lock`;
    let waited = 0;
    while (!this.files.createExclusive(lock)) {
      const age = this.files.ageMs(lock);
      if (age !== undefined && age > this.staleMs) {
        this.files.remove(lock);
        continue;
      }
      if (waited >= this.timeoutMs) {
        throw new ArtifactIndexError(`Timed out after ${this.timeoutMs} ms waiting for the artifact index lock ${lock}; another show may be running. Remove the file if it is stale`);
      }
      this.sleep(this.retryMs);
      waited += this.retryMs;
    }
    try {
      return action();
    } finally {
      this.files.remove(lock);
    }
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
    const file = this.file(target);
    const text = this.files.read(file);
    if (text === undefined) return {};
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new ArtifactIndexError(`Artifact index ${file} is not valid JSON; fix or remove it`);
    }
    const parsed = ArtifactIndexFileSchema.safeParse(json);
    if (!parsed.success) {
      throw new ArtifactIndexError(`Artifact index ${file} is invalid: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}; fix or remove it`);
    }
    return parsed.data;
  }
}

export const artifactIndex: ArtifactIndex = new FileArtifactIndex();
