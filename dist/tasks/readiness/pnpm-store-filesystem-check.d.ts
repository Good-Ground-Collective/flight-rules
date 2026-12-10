import { z } from "zod";
import type { ReadinessCheck } from "./readiness.schema.js";
declare const PnpmStoreFilesystemCheckPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    worktreeRoot: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
/** Warns when ticket worktrees cannot share the pnpm store by hard link. */
export interface PnpmStoreFilesystemCheck {
    inspect(): Promise<ReadinessCheck>;
}
/**
 * pnpm installs a ticket worktree by hard-linking packages out of its store,
 * which only works when the store and the worktrees sit on one filesystem;
 * across two it copies every package, and each worktree install gets slow.
 * The check is advisory because bind mounts can share a device id and still
 * refuse hard links.
 */
export declare class NodePnpmStoreFilesystemCheck implements PnpmStoreFilesystemCheck {
    private readonly cwd;
    private readonly env;
    private readonly timeoutMs;
    private readonly worktreeRoot;
    constructor(props: z.input<typeof PnpmStoreFilesystemCheckPropsSchema>);
    inspect(): Promise<ReadinessCheck>;
    private skipped;
    private usesPnpm;
    private storePath;
    private exists;
    private deviceOfNearestAncestor;
}
export {};
