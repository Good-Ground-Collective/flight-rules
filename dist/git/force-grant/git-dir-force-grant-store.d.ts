import { z } from "zod";
import type { ForceGrantStore } from "./force-grant-store.js";
declare const GitDirForceGrantStorePropsSchema: z.ZodObject<{
    cwd: z.ZodString;
}, z.core.$strip>;
/**
 * Keeps the grant as `flight-rules/force-grant.json` in the repository's
 * common git dir, which the main checkout and every linked worktree share
 * and which the working tree never tracks. A grant file whose expiry lies
 * more than 24 hours ahead is not live, so a hand-written file cannot grant
 * force indefinitely.
 */
export declare class GitDirForceGrantStore implements ForceGrantStore {
    private readonly cwd;
    constructor(props: z.input<typeof GitDirForceGrantStorePropsSchema>);
    /** The absolute path the grant is stored at; throws `ForceGrantRepositoryError` outside a repository. */
    path(): string;
    grant(hours: number): Date;
    revoke(): boolean;
    isLive(): boolean;
}
export {};
