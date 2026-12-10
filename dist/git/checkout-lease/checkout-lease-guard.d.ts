import { z } from "zod";
import { GitCommonDirReader } from "../common-dir-reader/git-common-dir-reader.js";
import { WorktreeLocator } from "../worktree-locator/worktree-locator.js";
import { RepositoryLeaseStore } from "../repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../repository-lease/session-lease-holders.js";
declare const CheckoutLeaseGuardPropsSchema: z.ZodObject<{
    leases: z.ZodDefault<z.ZodInstanceOf<RepositoryLeaseStore>>;
    holders: z.ZodDefault<z.ZodInstanceOf<SessionLeaseHolders>>;
    worktrees: z.ZodDefault<z.ZodInstanceOf<WorktreeLocator>>;
    commonDirs: z.ZodDefault<z.ZodInstanceOf<GitCommonDirReader>>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
}, z.core.$strip>;
export type CheckoutLeaseGuardProps = z.input<typeof CheckoutLeaseGuardPropsSchema>;
/**
 * The main checkout is shared by every session in a repository, so a command
 * that changes it runs while the session holds the checkout lease. A linked
 * worktree belongs to one session and a directory outside any repository has
 * nothing to share, so neither takes the lease. The lease is renewed on an
 * interval shorter than its lifetime while the command runs, so a command that
 * outlasts the lifetime still excludes other sessions.
 */
export declare class CheckoutLeaseGuard {
    private readonly leases;
    private readonly holders;
    private readonly worktrees;
    private readonly commonDirs;
    private readonly env;
    constructor(props?: CheckoutLeaseGuardProps);
    run<T>(cwd: string, action: () => Promise<T>): Promise<T>;
    private renew;
}
export {};
