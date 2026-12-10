import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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
  WorktreeRegistryRepositoryError,
} from "./worktree-registry-errors.js";
import type { WorktreeRegistry } from "./worktree-registry.js";

const GitDirWorktreeRegistryPropsSchema = z.object({
  cwd: z.string().min(1).describe("Any directory inside the repository; every worktree of it shares one registry"),
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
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

  constructor(props: z.input<typeof GitDirWorktreeRegistryPropsSchema>) {
    const parsed = GitDirWorktreeRegistryPropsSchema.parse(props);
    this.cwd = parsed.cwd;
    this.repositoryRoots = parsed.repositoryRoots;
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
    const others = this.readStored().filter((existing) => existing.ticket !== valid.ticket);
    if (others.length >= maxRegisteredWorktrees) throw new WorktreeRegistryFullError(maxRegisteredWorktrees);
    this.write([...others, stored]);
  }

  forget(ticket: string): boolean {
    const stored = this.readStored();
    const remaining = stored.filter((existing) => existing.ticket !== ticket);
    if (remaining.length === stored.length) return false;
    this.write(remaining);
    return true;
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
