import { z } from "zod";
import { GitCommonDirReader } from "../../git/common-dir-reader/git-common-dir-reader.js";
import { type LeaseAcquisition, type LeaseHolder, type LeaseKey, type RepositoryLease } from "./repository-lease.schema.js";
declare const RepositoryLeaseStorePropsSchema: z.ZodObject<{
    commonDirs: z.ZodDefault<z.ZodInstanceOf<GitCommonDirReader>>;
    guardStaleMs: z.ZodDefault<z.ZodNumber>;
    guardAttempts: z.ZodDefault<z.ZodNumber>;
    guardPauseMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export type RepositoryLeaseStoreProps = z.input<typeof RepositoryLeaseStorePropsSchema>;
/**
 * Keeps one lease file per mission scope, and one for the main checkout, under
 * `flight-rules/leases/` in the repository's git common directory, which every
 * worktree and any container mounting the repository shares. A lease names its
 * holder by session id, harness and host, and lapses at `expiresAt` unless the
 * holder renews it; a process id is never recorded or consulted.
 *
 * A new lease appears whole or not at all. Changing an existing lease, by
 * renewal, release or taking over an expired one, happens under a short-lived
 * `.break` guard file next to it, so two sessions racing for an expired lease
 * cannot both win.
 */
export declare class RepositoryLeaseStore {
    private readonly commonDirs;
    private readonly guardStaleMs;
    private readonly guardAttempts;
    private readonly guardPauseMs;
    constructor(props?: RepositoryLeaseStoreProps);
    /** Takes the lease when it is free, expired or already the holder's; otherwise returns the live lease that holds it. */
    acquire(cwd: string, key: LeaseKey, holder: LeaseHolder, ttlMs: number): LeaseAcquisition;
    /** Extends a lease the holder still has, even a lapsed one nobody has taken; returns undefined when it is gone or another session's. */
    renew(cwd: string, key: LeaseKey, holder: LeaseHolder, ttlMs: number): RepositoryLease | undefined;
    /** Removes the lease when the holder owns it; a lease held by anyone else is left alone. */
    release(cwd: string, key: LeaseKey, holder: LeaseHolder): boolean;
    read(cwd: string, key: LeaseKey): RepositoryLease | undefined;
    /** Every scope lease file in the repository, without creating the lease folder; a repository with none costs one failed directory read. */
    listScopes(cwd: string): RepositoryLease[];
    isLive(lease: RepositoryLease): boolean;
    isHeldBy(lease: RepositoryLease, holder: LeaseHolder): boolean;
    private scopeFileNames;
    private claim;
    private underGuard;
    private removeIfContent;
    private fresh;
    private renewed;
    private expiry;
    private create;
    private createExclusive;
    private replace;
    private readText;
    private parse;
    private ageMs;
    private pause;
    private errorCode;
    private tempPath;
    private fileFor;
    private nameFor;
}
export {};
