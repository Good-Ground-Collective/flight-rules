import { createHash, randomBytes } from "node:crypto";
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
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
  flightRulesHome: z.instanceof(FlightRulesHome).default(() => new FlightRulesHome()),
  guardStaleMs: z.number().int().positive().default(10_000),
  guardAttempts: z.number().int().positive().default(100),
  guardPauseMs: z.number().int().positive().default(20),
});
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
export class RepositoryLeaseStore {
  private readonly commonDirs: GitCommonDirReader;
  private readonly flightRulesHome: FlightRulesHome;
  private readonly guardStaleMs: number;
  private readonly guardAttempts: number;
  private readonly guardPauseMs: number;

  constructor(props: RepositoryLeaseStoreProps = {}) {
    const parsed = RepositoryLeaseStorePropsSchema.parse(props);
    this.commonDirs = parsed.commonDirs;
    this.flightRulesHome = parsed.flightRulesHome;
    this.guardStaleMs = parsed.guardStaleMs;
    this.guardAttempts = parsed.guardAttempts;
    this.guardPauseMs = parsed.guardPauseMs;
  }

  /** Takes the lease when it is free, expired or already the holder's; otherwise returns the live lease that holds it. */
  acquire(cwd: string | undefined, key: LeaseKey, holder: LeaseHolder, ttlMs: number): LeaseAcquisition {
    const earlier = this.earlierLease(cwd, key);
    if (earlier !== undefined && this.isLive(earlier.lease) && !this.isHeldBy(earlier.lease, holder)) return { acquired: false, lease: earlier.lease };

    const file = this.fileFor(cwd, key);
    for (let attempt = 0; attempt < this.guardAttempts; attempt += 1) {
      const created = this.create(file, this.fresh(key, holder, ttlMs));
      const taken = created !== undefined ? { acquired: true as const, lease: created } : this.underGuard(file, () => this.claim(file, key, holder, ttlMs));
      if (taken === undefined) continue;

      if (taken.acquired && earlier !== undefined) rmSync(earlier.file, { force: true });
      return taken;
    }
    throw new RepositoryLeaseBusyError(`another session is changing the lease at ${file}; try again`);
  }

  /** Extends a lease the holder still has, even a lapsed one nobody has taken; returns undefined when it is gone or another session's. */
  renew(cwd: string | undefined, key: LeaseKey, holder: LeaseHolder, ttlMs: number): RepositoryLease | undefined {
    for (const file of this.filesFor(cwd, key)) {
      const renewed = this.underGuard(file, () => {
        const existing = this.parse(this.readText(file));
        if (existing === undefined || !this.isHeldBy(existing, holder)) return undefined;
        const renewed = this.renewed(existing, ttlMs);
        this.replace(file, renewed);
        return renewed;
      });
      if (renewed !== undefined) return renewed;
    }
    return undefined;
  }

  /** Removes the lease, and the earlier one in the git common directory, when the holder owns it; a lease held by anyone else is left alone. */
  release(cwd: string | undefined, key: LeaseKey, holder: LeaseHolder): boolean {
    let released = false;
    for (const file of this.filesFor(cwd, key)) {
      const removed = this.underGuard(file, () => {
        const existing = this.parse(this.readText(file));
        if (existing === undefined || !this.isHeldBy(existing, holder)) return false;
        rmSync(file, { force: true });
        return true;
      });
      released = released || removed;
    }
    return released;
  }

  /** The lease for the key, preferring a live one when the earlier location also holds one. */
  read(cwd: string | undefined, key: LeaseKey): RepositoryLease | undefined {
    const found = this.filesFor(cwd, key).flatMap((file) => {
      const lease = this.parse(this.readText(file));
      return lease === undefined ? [] : [lease];
    });
    return found.find((lease) => this.isLive(lease)) ?? found[0];
  }

  /** Every scope lease in the flight-rules home and in the repository `cwd` is in, without creating a folder; none costs two failed directory reads. */
  listScopes(cwd: string | undefined): RepositoryLease[] {
    const commonDir = cwd === undefined ? undefined : this.commonDirs.find(cwd);
    const folders = [this.homeFolder(), ...(commonDir === undefined ? [] : [join(commonDir, "flight-rules", "leases")])];
    return folders.flatMap((folder) =>
      this.scopeFileNames(folder).flatMap((name) => {
        const lease = this.parse(this.readText(join(folder, name)));
        return lease === undefined || lease.kind !== "scope" ? [] : [lease];
      }),
    );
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
      ...(key.kind === "scope" ? { ...(key.trackerIdentity === undefined ? {} : { trackerIdentity: key.trackerIdentity }), scope: key.scope, id: key.id } : {}),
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

  private homeFolder(): string {
    return this.flightRulesHome.path("leases");
  }

  private fileFor(cwd: string | undefined, key: LeaseKey): string {
    const valid = LeaseKeySchema.parse(key);
    if (valid.kind === "scope" && valid.trackerIdentity !== undefined) {
      mkdirSync(this.homeFolder(), { recursive: true });
      return join(this.homeFolder(), this.homeNameFor(valid.trackerIdentity, valid.scope, valid.id));
    }

    const folder = this.commonDirFolder(cwd);
    if (folder === undefined) throw new RepositoryLeaseLocationError(`${cwd ?? "no directory"} is not inside a git repository, so there is nowhere to keep a lease`);
    mkdirSync(folder, { recursive: true });
    return join(folder, this.nameFor(valid));
  }

  private commonDirFolder(cwd: string | undefined): string | undefined {
    const commonDir = cwd === undefined ? undefined : this.commonDirs.find(cwd);
    return commonDir === undefined ? undefined : join(commonDir, "flight-rules", "leases");
  }

  private earlierLease(cwd: string | undefined, key: LeaseKey): { file: string; lease: RepositoryLease } | undefined {
    const file = this.earlierFile(cwd, key);
    const lease = file === undefined ? undefined : this.parse(this.readText(file));
    return file === undefined || lease === undefined ? undefined : { file, lease };
  }

  private earlierFile(cwd: string | undefined, key: LeaseKey): string | undefined {
    if (key.kind !== "scope" || key.trackerIdentity === undefined) return undefined;
    const folder = this.commonDirFolder(cwd);
    return folder === undefined ? undefined : join(folder, this.nameFor({ kind: "scope", scope: key.scope, id: key.id }));
  }

  private filesFor(cwd: string | undefined, key: LeaseKey): string[] {
    const earlier = this.earlierFile(cwd, key);
    return [this.fileFor(cwd, key), ...(earlier !== undefined && this.readText(earlier) !== undefined ? [earlier] : [])];
  }

  private nameFor(key: LeaseKey): string {
    if (key.kind === "checkout") return "checkout.json";
    return `scope-${createHash("sha256").update(JSON.stringify([key.scope, key.id])).digest("hex").slice(0, 32)}.json`;
  }

  private homeNameFor(trackerIdentity: string, scope: string, id: string): string {
    return `scope-${createHash("sha256").update(JSON.stringify([trackerIdentity, scope, id])).digest("hex").slice(0, 32)}.json`;
  }
}
