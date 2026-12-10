import { createHash, randomBytes } from "node:crypto";
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { GitCommonDirReader } from "../../git/common-dir-reader/git-common-dir-reader.js";
import { RepositoryLeaseBusyError, RepositoryLeaseLocationError } from "./repository-lease-errors.js";
import {
  LeaseKeySchema,
  RepositoryLeaseSchema,
  repositoryLeaseMaxLifetimeMs,
  type LeaseAcquisition,
  type LeaseHolder,
  type LeaseKey,
  type RepositoryLease,
} from "./repository-lease.schema.js";

const RepositoryLeaseStorePropsSchema = z.object({
  commonDirs: z.instanceof(GitCommonDirReader).default(() => new GitCommonDirReader()),
  guardStaleMs: z.number().int().positive().default(10_000),
  guardAttempts: z.number().int().positive().default(100),
  guardPauseMs: z.number().int().positive().default(20),
});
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
export class RepositoryLeaseStore {
  private readonly commonDirs: GitCommonDirReader;
  private readonly guardStaleMs: number;
  private readonly guardAttempts: number;
  private readonly guardPauseMs: number;

  constructor(props: RepositoryLeaseStoreProps = {}) {
    const parsed = RepositoryLeaseStorePropsSchema.parse(props);
    this.commonDirs = parsed.commonDirs;
    this.guardStaleMs = parsed.guardStaleMs;
    this.guardAttempts = parsed.guardAttempts;
    this.guardPauseMs = parsed.guardPauseMs;
  }

  /** Takes the lease when it is free, expired or already the holder's; otherwise returns the live lease that holds it. */
  acquire(cwd: string, key: LeaseKey, holder: LeaseHolder, ttlMs: number): LeaseAcquisition {
    const file = this.fileFor(cwd, key);
    for (let attempt = 0; attempt < this.guardAttempts; attempt += 1) {
      const created = this.create(file, this.fresh(key, holder, ttlMs));
      if (created !== undefined) return { acquired: true, lease: created };

      const claimed = this.underGuard(file, () => this.claim(file, key, holder, ttlMs));
      if (claimed !== undefined) return claimed;
    }
    throw new RepositoryLeaseBusyError(`another session is changing the lease at ${file}; try again`);
  }

  /** Extends a lease the holder still has, even a lapsed one nobody has taken; returns undefined when it is gone or another session's. */
  renew(cwd: string, key: LeaseKey, holder: LeaseHolder, ttlMs: number): RepositoryLease | undefined {
    const file = this.fileFor(cwd, key);
    return this.underGuard(file, () => {
      const existing = this.parse(this.readText(file));
      if (existing === undefined || !this.isHeldBy(existing, holder)) return undefined;
      const renewed = this.renewed(existing, ttlMs);
      this.replace(file, renewed);
      return renewed;
    });
  }

  /** Removes the lease when the holder owns it; a lease held by anyone else is left alone. */
  release(cwd: string, key: LeaseKey, holder: LeaseHolder): boolean {
    const file = this.fileFor(cwd, key);
    return this.underGuard(file, () => {
      const existing = this.parse(this.readText(file));
      if (existing === undefined || !this.isHeldBy(existing, holder)) return false;
      rmSync(file, { force: true });
      return true;
    });
  }

  read(cwd: string, key: LeaseKey): RepositoryLease | undefined {
    return this.parse(this.readText(this.fileFor(cwd, key)));
  }

  /** Every scope lease file in the repository, without creating the lease folder; a repository with none costs one failed directory read. */
  listScopes(cwd: string): RepositoryLease[] {
    const commonDir = this.commonDirs.find(cwd);
    if (commonDir === undefined) return [];

    const folder = join(commonDir, "flight-rules", "leases");
    return this.scopeFileNames(folder).flatMap((name) => {
      const lease = this.parse(this.readText(join(folder, name)));
      return lease === undefined || lease.kind !== "scope" ? [] : [lease];
    });
  }

  isLive(lease: RepositoryLease): boolean {
    const remaining = Date.parse(lease.expiresAt) - Date.now();
    return remaining > 0 && remaining <= repositoryLeaseMaxLifetimeMs;
  }

  isHeldBy(lease: RepositoryLease, holder: LeaseHolder): boolean {
    return lease.holder.sessionId === holder.sessionId && lease.holder.harness === holder.harness && lease.holder.host === holder.host;
  }

  private scopeFileNames(folder: string): string[] {
    try {
      return readdirSync(folder).filter((name) => name.startsWith("scope-") && name.endsWith(".json"));
    } catch {
      return [];
    }
  }

  private claim(file: string, key: LeaseKey, holder: LeaseHolder, ttlMs: number): LeaseAcquisition | undefined {
    const text = this.readText(file);
    if (text === undefined) return undefined;

    const existing = this.parse(text);
    if (existing !== undefined && this.isHeldBy(existing, holder)) {
      const renewed = this.renewed(existing, ttlMs);
      this.replace(file, renewed);
      return { acquired: true, lease: renewed };
    }
    if (existing !== undefined && this.isLive(existing)) return { acquired: false, lease: existing };

    const lease = this.fresh(key, holder, ttlMs);
    this.replace(file, lease);
    return { acquired: true, lease };
  }

  private underGuard<T>(file: string, action: () => T): T {
    const guard = `${file}.break`;
    const token = randomBytes(16).toString("hex");
    for (let attempt = 0; attempt < this.guardAttempts; attempt += 1) {
      if (this.createExclusive(guard, token)) {
        try {
          return action();
        } finally {
          this.removeIfContent(guard, token);
        }
      }

      const observed = this.readText(guard);
      if (observed !== undefined && this.ageMs(guard) > this.guardStaleMs) this.removeIfContent(guard, observed);
      else this.pause();
    }
    throw new RepositoryLeaseBusyError(`another session is changing the lease at ${file}; try again`);
  }

  private removeIfContent(file: string, content: string): void {
    if (this.readText(file) === content) rmSync(file, { force: true });
  }

  private fresh(key: LeaseKey, holder: LeaseHolder, ttlMs: number): RepositoryLease {
    const now = Date.now();
    const instant = new Date(now).toISOString();
    return RepositoryLeaseSchema.parse({
      v: 1,
      kind: key.kind,
      ...(key.kind === "scope" ? { scope: key.scope, id: key.id } : {}),
      holder,
      acquiredAt: instant,
      renewedAt: instant,
      expiresAt: this.expiry(now, ttlMs),
    });
  }

  private renewed(lease: RepositoryLease, ttlMs: number): RepositoryLease {
    const now = Date.now();
    return RepositoryLeaseSchema.parse({ ...lease, renewedAt: new Date(now).toISOString(), expiresAt: this.expiry(now, ttlMs) });
  }

  private expiry(now: number, ttlMs: number): string {
    return new Date(now + Math.min(ttlMs, repositoryLeaseMaxLifetimeMs)).toISOString();
  }

  private create(file: string, lease: RepositoryLease): RepositoryLease | undefined {
    const temp = this.tempPath(file);
    try {
      writeFileSync(temp, JSON.stringify(lease, null, 2) + "\n", { mode: 0o600 });
      linkSync(temp, file);
      return lease;
    } catch (error) {
      if (this.errorCode(error) === "EEXIST") return undefined;
      return this.createExclusive(file, JSON.stringify(lease, null, 2) + "\n") ? lease : undefined;
    } finally {
      rmSync(temp, { force: true });
    }
  }

  private createExclusive(file: string, content: string): boolean {
    try {
      writeFileSync(file, content, { flag: "wx", mode: 0o600 });
      return true;
    } catch (error) {
      if (this.errorCode(error) === "EEXIST") return false;
      throw error;
    }
  }

  private replace(file: string, lease: RepositoryLease): void {
    const temp = this.tempPath(file);
    try {
      writeFileSync(temp, JSON.stringify(lease, null, 2) + "\n", { mode: 0o600 });
      renameSync(temp, file);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }

  private readText(file: string): string | undefined {
    try {
      return readFileSync(file, "utf-8");
    } catch {
      return undefined;
    }
  }

  private parse(text: string | undefined): RepositoryLease | undefined {
    if (text === undefined) return undefined;
    try {
      const parsed = RepositoryLeaseSchema.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  private ageMs(file: string): number {
    try {
      return Date.now() - statSync(file).mtimeMs;
    } catch {
      return 0;
    }
  }

  private pause(): void {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, this.guardPauseMs);
  }

  private errorCode(error: unknown): string | undefined {
    return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : undefined;
  }

  private tempPath(file: string): string {
    return `${file}.${randomBytes(6).toString("hex")}.tmp`;
  }

  private fileFor(cwd: string, key: LeaseKey): string {
    const commonDir = this.commonDirs.find(cwd);
    if (commonDir === undefined) throw new RepositoryLeaseLocationError(`${cwd} is not inside a git repository, so there is nowhere to keep a lease`);

    const folder = join(commonDir, "flight-rules", "leases");
    mkdirSync(folder, { recursive: true });
    return join(folder, this.nameFor(LeaseKeySchema.parse(key)));
  }

  private nameFor(key: LeaseKey): string {
    if (key.kind === "checkout") return "checkout.json";
    return `scope-${createHash("sha256").update(JSON.stringify([key.scope, key.id])).digest("hex").slice(0, 32)}.json`;
  }
}
