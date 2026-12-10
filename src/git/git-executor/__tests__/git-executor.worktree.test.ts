import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NodeGitExecutor } from "../git-executor.js";

describe("NodeGitExecutor worktree verbs against real repos", () => {
  let root: string;
  let main: string;
  let worktree: string;

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
  const executorIn = (cwd: string): NodeGitExecutor => new NodeGitExecutor({ cwd });

  beforeEach(async () => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "fr-executor-worktree-")));
    main = join(root, "main");
    worktree = join(root, "wt");
    const origin = join(root, "origin.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
    execFileSync("git", ["init", "-q", "-b", "main", main]);
    git(main, "commit", "-q", "--allow-empty", "-m", "root");
    git(main, "remote", "add", "origin", origin);
    git(main, "push", "-q", "origin", "main");
    await executorIn(main).fetch("origin", "main");
    await executorIn(main).worktreeAdd(worktree, "feat/x", "origin/main");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("lists the main checkout and the new worktree with their branches", async () => {
    const entries = await executorIn(main).worktreeList();
    expect(entries.map((entry) => [entry.path, entry.branch])).toEqual([
      [main, "main"],
      [worktree, "feat/x"],
    ]);
  });

  it("reports cleanliness, counting untracked files as changes", async () => {
    expect(await executorIn(main).isClean(worktree)).toBe(true);
    writeFileSync(join(worktree, "a.txt"), "x");
    expect(await executorIn(main).isClean(worktree)).toBe(false);
  });

  it("lists every changed path, untracked files one by one and both paths of a rename", async () => {
    writeFileSync(join(worktree, "old.txt"), "x");
    git(worktree, "add", "old.txt");
    git(worktree, "commit", "-q", "-m", "old");
    git(worktree, "mv", "old.txt", "new.txt");
    execFileSync("mkdir", ["-p", join(worktree, "dir")]);
    writeFileSync(join(worktree, "dir", "a.txt"), "a");
    writeFileSync(join(worktree, "dir", "b.txt"), "b");

    const paths = await executorIn(main).changedPaths(worktree);

    expect(paths.sort()).toEqual(["dir/a.txt", "dir/b.txt", "new.txt", "old.txt"]);
  });

  it("counts commits not on origin/<base> when there is no upstream, and not on the upstream once there is one", async () => {
    expect(await executorIn(main).unpushedCommits(worktree, "main")).toBe(0);
    git(worktree, "commit", "-q", "--allow-empty", "-m", "work");
    expect(await executorIn(main).unpushedCommits(worktree, "main")).toBe(1);
    git(worktree, "push", "-q", "-u", "origin", "feat/x");
    expect(await executorIn(main).unpushedCommits(worktree, "main")).toBe(0);
  });

  it("refuses to remove a dirty worktree and removes a clean one", async () => {
    writeFileSync(join(worktree, "a.txt"), "x");
    await expect(executorIn(main).worktreeRemove(worktree)).rejects.toThrow();
    rmSync(join(worktree, "a.txt"));
    await executorIn(main).worktreeRemove(worktree);
    expect((await executorIn(main).worktreeList()).map((entry) => entry.path)).toEqual([main]);
  });

  it("reports whether git ignores a path", async () => {
    writeFileSync(join(main, ".gitignore"), "ignored/\n");
    expect(await executorIn(main).isIgnored(join(main, "ignored", "x"))).toBe(true);
    expect(await executorIn(main).isIgnored(join(main, "other", "x"))).toBe(false);
  });

  it("attaches to an existing local branch without resetting it, and creates a missing one from the start point", async () => {
    git(worktree, "commit", "-q", "--allow-empty", "-m", "work");
    const tip = git(worktree, "rev-parse", "HEAD");
    await executorIn(main).worktreeRemove(worktree);
    await executorIn(main).worktreeAdd(worktree, "feat/x", "origin/main");
    expect(git(worktree, "rev-parse", "HEAD")).toBe(tip);

    const fresh = join(root, "wt2");
    await executorIn(main).worktreeAdd(fresh, "feat/y", "origin/main");
    expect(git(fresh, "rev-parse", "HEAD")).toBe(git(main, "rev-parse", "origin/main"));
    expect(git(fresh, "rev-parse", "--abbrev-ref", "HEAD")).toBe("feat/y");
  });
});
