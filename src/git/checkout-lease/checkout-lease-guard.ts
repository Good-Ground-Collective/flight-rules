import { z } from "zod";
import { GitCommonDirReader } from "../common-dir-reader/git-common-dir-reader.js";
import { WorktreeLocator } from "../worktree-locator/worktree-locator.js";
import { RepositoryLeaseStore } from "../repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../repository-lease/session-lease-holders.js";
import { checkoutLeaseRenewalIntervalMs, checkoutLeaseTtlMs, type LeaseHolder, type LeaseKey } from "../repository-lease/repository-lease.schema.js";
import { CheckoutLeaseHeldError } from "./checkout-lease-errors.js";

const CheckoutLeaseGuardPropsSchema = z.object({
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  holders: z.instanceof(SessionLeaseHolders).default(() => new SessionLeaseHolders()),
  worktrees: z.instanceof(WorktreeLocator).default(() => new WorktreeLocator()),
  commonDirs: z.instanceof(GitCommonDirReader).default(() => new GitCommonDirReader()),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
});
export type CheckoutLeaseGuardProps = z.input<typeof CheckoutLeaseGuardPropsSchema>;

/**
 * The main checkout is shared by every session in a repository, so a command
 * that changes it runs while the session holds the checkout lease. A linked
 * worktree belongs to one session and a directory outside any repository has
 * nothing to share, so neither takes the lease. The lease is renewed on an
 * interval shorter than its lifetime while the command runs, so a command that
 * outlasts the lifetime still excludes other sessions.
 */
export class CheckoutLeaseGuard {
  private readonly leases: RepositoryLeaseStore;
  private readonly holders: SessionLeaseHolders;
  private readonly worktrees: WorktreeLocator;
  private readonly commonDirs: GitCommonDirReader;
  private readonly env: Record<string, string | undefined>;

  constructor(props: CheckoutLeaseGuardProps = {}) {
    const parsed = CheckoutLeaseGuardPropsSchema.parse(props);
    this.leases = parsed.leases;
    this.holders = parsed.holders;
    this.worktrees = parsed.worktrees;
    this.commonDirs = parsed.commonDirs;
    this.env = parsed.env;
  }

  async run<T>(cwd: string, action: () => Promise<T>): Promise<T> {
    if (this.commonDirs.find(cwd) === undefined || this.worktrees.mainCheckoutFor(cwd) !== undefined) return action();

    const { holder } = this.holders.fromEnvironment(this.env);
    const key = { kind: "checkout" } as const;
    const result = this.leases.acquire(cwd, key, holder, checkoutLeaseTtlMs);
    if (!result.acquired) {
      throw new CheckoutLeaseHeldError(
        `the main checkout is in use by ${this.holders.describeHolder(result.lease)}; wait for it to finish, or work in a linked worktree`,
      );
    }

    const renewal = setInterval(() => this.renew(cwd, key, holder), checkoutLeaseRenewalIntervalMs);
    renewal.unref();

    try {
      return await action();
    } finally {
      clearInterval(renewal);
      this.leases.release(cwd, key, holder);
    }
  }

  private renew(cwd: string, key: LeaseKey, holder: LeaseHolder): void {
    try {
      this.leases.renew(cwd, key, holder, checkoutLeaseTtlMs);
    } catch {
      return;
    }
  }
}
