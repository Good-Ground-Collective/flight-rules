import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { agentArtifact, agentArtifactWidths } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
import { LocalAtomicFiles } from "../../shared/atomic-files/local-atomic-files.js";
import { ExtensionArtifactFileKinds, type ArtifactFileKinds } from "../artifact-file-kinds/artifact-file-kinds.js";
import { FileArtifactIndex, type ArtifactIndex } from "../artifact-index/artifact-index.js";
import { ShowUsageError } from "../errors.js";

const PublishPropsSchema = z.object({
  root: z.string().min(1).describe("The mailbox root"),
  sessionId: z.string().min(1),
  path: z.string().min(1).describe("The file to publish"),
  title: z.string().min(1).optional().describe("Required for version 1; a later version keeps the title when absent"),
  artifactId: z.uuid().optional().describe("The artifact to publish a new version of"),
  width: z.enum(agentArtifactWidths).default("wide"),
});
export type PublishArtifactProps = z.input<typeof PublishPropsSchema>;

export interface PublishedArtifact {
  artifactId: string;
  version: number;
}

export interface ArtifactPublisher {
  /** Writes the content to `artifacts/<sha256>`, then a valid `agent.artifact` to the session outbox. */
  publish(props: PublishArtifactProps): PublishedArtifact;
}

/** Each file it writes appears whole, so a reader never sees half a message. */
export class MailboxArtifactPublisher implements ArtifactPublisher {
  private readonly files: AtomicFiles;
  private readonly index: ArtifactIndex;
  private readonly kinds: ArtifactFileKinds;

  constructor(props: { files?: AtomicFiles; index?: ArtifactIndex; kinds?: ArtifactFileKinds } = {}) {
    this.files = props.files ?? new LocalAtomicFiles();
    this.index = props.index ?? new FileArtifactIndex({ files: this.files });
    this.kinds = props.kinds ?? new ExtensionArtifactFileKinds();
  }

  publish(props: PublishArtifactProps): PublishedArtifact {
    const parsed = PublishPropsSchema.parse(props);
    return this.index.exclusive({ root: parsed.root, sessionId: parsed.sessionId }, () => this.publishLocked(parsed));
  }

  private publishLocked(parsed: z.output<typeof PublishPropsSchema>): PublishedArtifact {
    const { kind, mediaType } = this.kinds.of(parsed.path);
    const artifactId = parsed.artifactId ?? randomUUID();
    // Reading the index for a first version too is what validates it before anything is written.
    const previous = this.index.find({ root: parsed.root, sessionId: parsed.sessionId, artifactId });
    if (parsed.artifactId !== undefined && previous === undefined) {
      throw new ShowUsageError(`Unknown artifact ${parsed.artifactId}: it was not shown in this session`);
    }
    if (previous !== undefined && previous.kind !== kind) {
      throw new ShowUsageError(`Artifact ${parsed.artifactId} is ${previous.kind}; ${parsed.path} is ${kind}, and a version keeps its kind`);
    }
    const title = parsed.title ?? previous?.title;
    if (title === undefined) throw new ShowUsageError("--title is required for the first version of an artifact");

    let content: Buffer;
    try {
      content = readFileSync(parsed.path);
    } catch (error) {
      throw new ShowUsageError(`Cannot read ${parsed.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const sha256 = createHash("sha256").update(content).digest("hex");
    const version = (previous?.version ?? 0) + 1;
    const id = randomUUID();
    const envelope = agentArtifact.schema.parse({
      schemaVersion: agentArtifact.version,
      kind: agentArtifact.kind,
      id,
      emittedAt: new Date().toISOString(),
      payload: {
        sessionId: parsed.sessionId,
        artifactId,
        version,
        title,
        kind,
        widths: [parsed.width],
        variants: [{ key: "default", label: title, content: { sha256, bytes: content.length, mediaType } }],
      },
    });

    const mailbox = new SessionMailbox({ root: parsed.root, sessionId: parsed.sessionId });
    const contentFile = mailbox.artifactFile(sha256);
    if (!this.files.exists(contentFile)) this.files.write(contentFile, content);
    this.files.write(mailbox.outboxFile(id), JSON.stringify(envelope, null, 2) + "\n");
    this.index.record({ root: parsed.root, sessionId: parsed.sessionId, artifactId, entry: { version, title, kind } });
    return { artifactId, version };
  }
}

export const artifactPublisher: ArtifactPublisher = new MailboxArtifactPublisher();
