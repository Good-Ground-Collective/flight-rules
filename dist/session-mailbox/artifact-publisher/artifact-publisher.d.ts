import { z } from "zod";
import { type ArtifactFileKinds } from "../artifact-file-kinds/artifact-file-kinds.js";
import { type ArtifactIndex } from "../artifact-index/artifact-index.js";
import { type MailboxFiles } from "../mailbox-files/mailbox-files.js";
declare const PublishPropsSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
    path: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
    artifactId: z.ZodOptional<z.ZodUUID>;
    width: z.ZodDefault<z.ZodEnum<{
        compact: "compact";
        wide: "wide";
    }>>;
}, z.core.$strip>;
export type PublishArtifactProps = z.input<typeof PublishPropsSchema>;
export interface PublishedArtifact {
    artifactId: string;
    version: number;
}
export interface ArtifactPublisher {
    /** Writes the content to `artifacts/<sha256>`, then a valid `agent.artifact` to the session outbox. */
    publish(props: PublishArtifactProps): PublishedArtifact;
}
export declare class MailboxArtifactPublisher implements ArtifactPublisher {
    private readonly files;
    private readonly index;
    private readonly kinds;
    constructor(props?: {
        files?: MailboxFiles;
        index?: ArtifactIndex;
        kinds?: ArtifactFileKinds;
    });
    publish(props: PublishArtifactProps): PublishedArtifact;
    private publishLocked;
}
export declare const artifactPublisher: ArtifactPublisher;
export {};
