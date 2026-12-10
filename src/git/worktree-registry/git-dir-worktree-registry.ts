import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { z } from "zod";
import { GitRepositoryRootFinder } from "../../hooks/mission-marker/repository-root-finder.js";
import {
  StoredWorktreesSchema,
  WorktreeRecordSchema,
  maxRegisteredWorktrees,
  type WorktreeRecord,
} from "./worktree-registry.schema.js";
import {
  WorktreeRegistryCorruptError,
  WorktreeRegistryFullError,
  WorktreeRegistryLockError,
  WorktreeRegistryRepositoryError,
} from "./worktree-registry-errors.js";
import type { WorktreeRegistry } from "./worktree-registry.js";

const GitDirWorktreeRegistryPropsSchema = z.object({
  cwd: z.string().min(1).describe("Any directory inside the repository; every worktree of it shares one registry"),
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
  sleep: z.custom<(ms: number) => void>().default(() => (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)),
  retryMs: z.number().int().min(1).default(25),
  timeoutMs: z.number().int().min(1).default(10_000).describe("How long to wait for the registry lock before failing"),
  staleMs: z.number().int().min(1).default(30_000).describe("A lock older than this is taken to be left by a dead process"),
});

/**
 * Keeps the registry as `flight-rules/worktrees.json` in the repository's
 * common git dir, so the main checkout, every linked worktree and every
 * container mounting the repository see the same records. Paths are stored
 * relative to the main checkout, which survives the checkout being mounted
 * somewhere else.
 */
export class GitDirWorktreeRegistry implements WorktreeRegistry {
  private readonly cwd: string;
  private readonly repositoryRoots: GitRepositoryRootFinder;
  private readonly sleep: (ms: number) => void;
  private readonly retryMs: number;
  private readonly timeoutMs: number;
  private readonly staleMs: number;

  constructor(props: z.input<typeof GitDirWorktreeRegistryPropsSchema>) {
    const parsed = GitDirWorktreeRegistryPropsSchema.parse(props);
    this.cwd = parsed.cwd;
    this.repositoryRoots = parsed.repositoryRoots;
    this.sleep = parsed.sleep;
    this.retryMs = parsed.retryMs;
    this.timeoutMs = parsed.timeoutMs;
    this.staleMs = parsed.staleMs;
  }

  list(): WorktreeRecord[] {
    const mainCheckout = this.mainCheckout();
    return this.readStored().map((stored) => WorktreeRecordSchema.parse({ ...stored, path: resolve(mainCheckout, stored.path) }));
  }

  find(ticket: string): WorktreeRecord | undefined {
    return this.list().find((record) => record.ticket === ticket);
  }

  record(record: WorktreeRecord): void {
    const valid = WorktreeRecordSchema.parse(record);
    const stored = { ...valid, path: relative(this.mainCheckout(), valid.path) };
    this.exclusive(() => {
      const others = this.readStored().filter((existing) => existing.ticket !== valid.ticket);
      if (others.length >= maxRegisteredWorktrees) throw new WorktreeRegistryFullError(maxRegisteredWorktrees);
      this.write([...others, stored]);
    });
  }

  forget(ticket: string): boolean {
    return this.exclusive(() => {
      const stored = this.readStored();
      const remaining = stored.filter((existing) => existing.ticket !== ticket);
      if (remaining.length === stored.length) return false;
      this.write(remaining);
      return true;
    });
  }

  /** The absolute path the registry is stored at; throws `WorktreeRegistryRepositoryError` outside a repository. */
  path(): string {
    try {
      const commonDir = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
        cwd: this.cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      return join(commonDir, "flight-rules", "worktrees.json");
    } catch (cause) {
      throw new WorktreeRegistryRepositoryError({ cwd: this.cwd, cause });
    }
  }

  /** Holds the registry lock across a read-modify-write so concurrent processes never lose each other's records. */
  private exclusive<T>(action: () => T): T {
    const lock = `${this.path()}.lock`;
    mkdirSync(dirname(lock), { recursive: true });
    const token = randomUUID();
    let waited = 0;
    while (!this.createLock(lock, token)) {
      const age = this.ageMs(lock);
      if (age !== undefined && age > this.staleMs) {
        this.breakStale(lock);
        continue;
      }
      if (waited >= this.timeoutMs) throw new WorktreeRegistryLockError({ lock, timeoutMs: this.timeoutMs });
      this.sleep(this.retryMs);
      waited += this.retryMs;
    }
    try {
      return action();
    } finally {
      if (this.readLock(lock) === token) rmSync(lock, { force: true });
    }
  }

  /** Removes a stale lock only while holding a guard and only if it is still the lock that was seen stale. */
  private breakStale(lock: string): void {
    const observed = this.readLock(lock);
    const guard = `${lock}.break`;
    if (!this.createLock(guard, "")) {
      const guardAge = this.ageMs(guard);
      if (guardAge !== undefined && guardAge > this.staleMs) rmSync(guard, { force: true });
      else this.sleep(this.retryMs);
      return;
    }
    try {
      const age = this.ageMs(lock);
      if (observed !== undefined && this.readLock(lock) === observed && age !== undefined && age > this.staleMs) rmSync(lock, { force: true });
    } finally {
      rmSync(guard, { force: true });
    }
  }

  private createLock(path: string, contents: string): boolean {
    try {
      writeFileSync(path, contents, { flag: "wx" });
      return true;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") return false;
      throw error;
    }
  }

  private readLock(path: string): string | undefined {
    try {
      return readFileSync(path, "utf8");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }

  private ageMs(path: string): number | undefined {
    try {
      return Date.now() - statSync(path).mtimeMs;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }

  private mainCheckout(): string {
    const mainCheckout = this.repositoryRoots.findMain(this.cwd);
    if (mainCheckout === undefined) throw new WorktreeRegistryRepositoryError({ cwd: this.cwd });
    return mainCheckout;
  }

  private readStored(): z.infer<typeof StoredWorktreesSchema>["worktrees"] {
    const file = this.path();
    if (!existsSync(file)) return [];
    try {
      return StoredWorktreesSchema.parse(JSON.parse(readFileSync(file, "utf8"))).worktrees;
    } catch (cause) {
      throw new WorktreeRegistryCorruptError({ file, cause });
    }
  }

  private write(worktrees: z.infer<typeof StoredWorktreesSchema>["worktrees"]): void {
    const file = this.path();
    const temporary = `${file}.${process.pid}.tmp`;

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(temporary, JSON.stringify({ v: 1, worktrees }, null, 2) + "\n");
    renameSync(temporary, file);
  }
}
