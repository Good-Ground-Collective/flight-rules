import { z } from "zod";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { GitCommonDirReader } from "../../git/common-dir-reader/git-common-dir-reader.js";
import { type LeaseAcquisition, type LeaseHolder, type LeaseKey, type RepositoryLease } from "./repository-lease.schema.js";
declare const RepositoryLeaseStorePropsSchema: z.ZodObject<{
    commonDirs: z.ZodDefault<z.ZodInstanceOf<GitCommonDirReader>>;
    flightRulesHome: z.ZodDefault<z.ZodInstanceOf<FlightRulesHome>>;
    guardStaleMs: z.ZodDefault<z.ZodNumber>;
    guardAttempts: z.ZodDefault<z.ZodNumber>;
    guardPauseMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export type RepositoryLeaseStoreProps = z.input<typeof RepositoryLeaseStorePropsSchema>;
/**
 * Keeps one lease file per mission, keyed by tracker identity, scope and id,
 * under `<flight-rules home>/leases/`, and one for the main checkout under
 * `flight-rules/leases/` in the repository's git common directory, which every
 * worktree and any container mounting the repository shares. A scope lease that
 * still lives in the git common directory, from before scope leases moved, is
 * honoured while it lasts: it blocks another session from taking the scope, it
 * is renewed and released along with the new one, and it is read as a live
 * lease; taking the scope again moves it to the home directory. A lease names its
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
    private readonly flightRulesHome;
    private readonly guardStaleMs;
    private readonly guardAttempts;
    private readonly guardPauseMs;
    constructor(props?: RepositoryLeaseStoreProps);
    /** Takes the lease when it is free, expired or already the holder's; otherwise returns the live lease that holds it. */
    acquire(cwd: string | undefined, key: LeaseKey, holder: LeaseHolder, ttlMs: number): LeaseAcquisition;
    /** Extends a lease the holder still has, even a lapsed one nobody has taken; returns undefined when it is gone or another session's. */
    renew(cwd: string | undefined, key: LeaseKey, holder: LeaseHolder, ttlMs: number): RepositoryLease | undefined;
    /** Removes the lease, and the earlier one in the git common directory, when the holder owns it; a lease held by anyone else is left alone. */
    release(cwd: string | undefined, key: LeaseKey, holder: LeaseHolder): boolean;
    /** The lease for the key, preferring a live one when the earlier location also holds one. */
    read(cwd: string | undefined, key: LeaseKey): RepositoryLease | undefined;
    /** Every scope lease in the flight-rules home and in the repository `cwd` is in, without creating a folder; none costs two failed directory reads. */
    listScopes(cwd: string | undefined): RepositoryLease[];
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
    private homeFolder;
    private fileFor;
    private commonDirFolder;
    private earlierLease;
    private earlierFile;
    private filesFor;
    private nameFor;
    private homeNameFor;
}
export {};
