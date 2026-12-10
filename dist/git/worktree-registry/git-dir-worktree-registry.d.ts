import { z } from "zod";
import { GitRepositoryRootFinder } from "../../hooks/mission-marker/repository-root-finder.js";
import { type WorktreeRecord } from "./worktree-registry.schema.js";
import type { WorktreeRegistry } from "./worktree-registry.js";
declare const GitDirWorktreeRegistryPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    repositoryRoots: z.ZodDefault<z.ZodInstanceOf<GitRepositoryRootFinder>>;
    sleep: z.ZodDefault<z.ZodCustom<(ms: number) => void, (ms: number) => void>>;
    retryMs: z.ZodDefault<z.ZodNumber>;
    timeoutMs: z.ZodDefault<z.ZodNumber>;
    staleMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
/**
 * Keeps the registry as `flight-rules/worktrees.json` in the repository's
 * common git dir, so the main checkout, every linked worktree and every
 * container mounting the repository see the same records. Paths are stored
 * relative to the main checkout, which survives the checkout being mounted
 * somewhere else.
 */
export declare class GitDirWorktreeRegistry implements WorktreeRegistry {
    private readonly cwd;
    private readonly repositoryRoots;
    private readonly sleep;
    private readonly retryMs;
    private readonly timeoutMs;
    private readonly staleMs;
    constructor(props: z.input<typeof GitDirWorktreeRegistryPropsSchema>);
    list(): WorktreeRecord[];
    find(ticket: string): WorktreeRecord | undefined;
    record(record: WorktreeRecord): void;
    forget(ticket: string): boolean;
    /** The absolute path the registry is stored at; throws `WorktreeRegistryRepositoryError` outside a repository. */
    path(): string;
    /** Holds the registry lock across a read-modify-write so concurrent processes never lose each other's records. */
    private exclusive;
    /** Removes a stale lock only while holding a guard and only if it is still the lock that was seen stale. */
    private breakStale;
    private createLock;
    private readLock;
    private ageMs;
    private mainCheckout;
    private readStored;
    private write;
}
export {};
