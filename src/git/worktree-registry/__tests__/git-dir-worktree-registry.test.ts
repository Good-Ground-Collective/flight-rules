import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitDirWorktreeRegistry } from "../git-dir-worktree-registry.js";
import { WorktreeRegistryCorruptError, WorktreeRegistryFullError, WorktreeRegistryRepositoryError } from "../worktree-registry-errors.js";
import { maxRegisteredWorktrees, type WorktreeRecord } from "../worktree-registry.schema.js";

describe("GitDirWorktreeRegistry", () => {
  let root: string;
  let main: string;
  let linked: string;

  const record = (ticket: string): WorktreeRecord => ({
    ticket,
    path: join(main, ".claude", "worktrees", ticket),
    branch: `feat/${ticket}`,
    base: "main",
    createdAt: "2026-12-01T00:00:00.000Z",
  });

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "fr-registry-")));
    main = join(root, "main");
    linked = join(main, ".claude", "worktrees", "T-1");
    execFileSync("git", ["init", "-q", "-b", "main", main]);
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "root"], { cwd: main });
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", linked], { cwd: main });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("is shared between the main checkout and a linked worktree", () => {
    new GitDirWorktreeRegistry({ cwd: linked }).record(record("T-1"));
    expect(new GitDirWorktreeRegistry({ cwd: main }).find("T-1")).toEqual(record("T-1"));
  });

  it("replaces the record for the same ticket and forgets it on request", () => {
    const registry = new GitDirWorktreeRegistry({ cwd: main });
    registry.record(record("T-1"));
    registry.record({ ...record("T-1"), branch: "fix/T-1" });
    expect(registry.list()).toHaveLength(1);
    expect(registry.find("T-1")?.branch).toBe("fix/T-1");
    expect(registry.forget("T-1")).toBe(true);
    expect(registry.forget("T-1")).toBe(false);
    expect(registry.list()).toEqual([]);
  });

  it("resolves stored relative paths against wherever the main checkout is", () => {
    const registry = new GitDirWorktreeRegistry({ cwd: main });
    registry.record(record("T-1"));
    const stored = JSON.parse(readFileSync(registry.path(), "utf8")) as { worktrees: { path: string }[] };
    expect(stored.worktrees[0]?.path).toBe(join(".claude", "worktrees", "T-1"));
  });

  it("holds at most 200 worktrees", () => {
    const registry = new GitDirWorktreeRegistry({ cwd: main });
    mkdirSync(join(main, ".git", "flight-rules"), { recursive: true });
    const worktrees = Array.from({ length: maxRegisteredWorktrees }, (_, index) => ({ ...record(`T-${index}`), path: `p${index}` }));
    writeFileSync(registry.path(), JSON.stringify({ v: 1, worktrees }));
    expect(() => registry.record(record("extra"))).toThrow(WorktreeRegistryFullError);
    registry.record(record("T-0"));
  });

  it("rejects a registry file it cannot read", () => {
    const registry = new GitDirWorktreeRegistry({ cwd: main });
    mkdirSync(join(main, ".git", "flight-rules"), { recursive: true });
    writeFileSync(registry.path(), "not json");
    expect(() => registry.list()).toThrow(WorktreeRegistryCorruptError);
  });

  it("rejects a ticket id that could escape its directory", () => {
    const registry = new GitDirWorktreeRegistry({ cwd: main });
    expect(() => registry.record(record("a/b"))).toThrow();
    expect(() => registry.record(record(".."))).toThrow();
  });

  it("throws outside a repository", () => {
    expect(() => new GitDirWorktreeRegistry({ cwd: root }).list()).toThrow(WorktreeRegistryRepositoryError);
  });
});
