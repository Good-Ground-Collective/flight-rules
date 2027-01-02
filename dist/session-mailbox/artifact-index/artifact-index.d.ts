import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
export declare const ArtifactIndexEntrySchema: z.ZodObject<{
    version: z.ZodNumber;
    title: z.ZodString;
    kind: z.ZodEnum<{
        document: "document";
        markdown: "markdown";
        image: "image";
        html: "html";
        mermaid: "mermaid";
    }>;
}, z.core.$strip>;
export type ArtifactIndexEntry = z.infer<typeof ArtifactIndexEntrySchema>;
declare const ArtifactIndexTargetSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
    artifactId: z.ZodString;
}, z.core.$strip>;
export type ArtifactIndexTarget = z.input<typeof ArtifactIndexTargetSchema>;
declare const IndexLocationSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
}, z.core.$strip>;
export type ArtifactIndexLocation = z.input<typeof IndexLocationSchema>;
declare const LockPropsSchema: z.ZodObject<{
    files: z.ZodOptional<z.ZodCustom<AtomicFiles, AtomicFiles>>;
    sleep: z.ZodDefault<z.ZodCustom<(ms: number) => void, (ms: number) => void>>;
    retryMs: z.ZodDefault<z.ZodNumber>;
    timeoutMs: z.ZodDefault<z.ZodNumber>;
    staleMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export interface ArtifactIndex {
    /**
     * Runs the action while holding the session's index lock, so a read of the
     * index and the record that follows it are one step across processes.
     */
    exclusive<T>(location: ArtifactIndexLocation, action: () => T): T;
    /** The latest version this session published for the artifact, or undefined when it never did. */
    find(target: ArtifactIndexTarget): ArtifactIndexEntry | undefined;
    record(target: ArtifactIndexTarget & {
        entry: ArtifactIndexEntry;
    }): void;
}
/**
 * Keeps what a session has published in a dot-file beside its mailbox folders,
 * which readers ignore. It is how `show` raises a version and how `ask` knows
 * an artifact was shown in this session.
 */
export declare class FileArtifactIndex implements ArtifactIndex {
    private readonly files;
    private readonly sleep;
    private readonly retryMs;
    private readonly timeoutMs;
    private readonly staleMs;
    constructor(props?: z.input<typeof LockPropsSchema>);
    exclusive<T>(location: ArtifactIndexLocation, action: () => T): T;
    find(target: ArtifactIndexTarget): ArtifactIndexEntry | undefined;
    record(target: ArtifactIndexTarget & {
        entry: ArtifactIndexEntry;
    }): void;
    /**
     * Removes a stale lock only while holding a short-lived guard and only if it
     * is still the lock that was seen stale, so a lock another process has since
     * acquired is never removed.
     */
    private breakStale;
    private file;
    private read;
}
export declare const artifactIndex: ArtifactIndex;
export {};
