import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NodeGitExecutor } from "../git-executor.js";
import { MergeConflictError, NoMergeInProgressError } from "../merge-errors.js";

describe("NodeGitExecutor merge against real repos", () => {
  let root: string;
  let repo: string;

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.editor=false", ...args],
      { cwd, encoding: "utf8" },
    ).trim();
  const executorIn = (cwd: string): NodeGitExecutor => new NodeGitExecutor({ cwd });
  const commitFile = (cwd: string, name: string, content: string): void => {
    writeFileSync(join(cwd, name), content);
    git(cwd, "add", name);
    git(cwd, "commit", "-q", "-m", `edit ${name}`);
  };
  const diverge = (cwd: string): void => {
    git(cwd, "checkout", "-q", "-b", "topic");
    commitFile(cwd, "a.txt", "topic\n");
    commitFile(cwd, "b.txt", "topic\n");
    git(cwd, "checkout", "-q", "main");
    commitFile(cwd, "a.txt", "main\n");
    commitFile(cwd, "b.txt", "main\n");
    git(cwd, "checkout", "-q", "topic");
  };

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "fr-merge-")));
    repo = join(root, "repo");
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    git(repo, "config", "user.name", "t");
    git(repo, "config", "user.email", "t@t");
    commitFile(repo, "a.txt", "base\n");
    commitFile(repo, "b.txt", "base\n");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("creates a merge commit with git's default message for diverged branches", async () => {
    git(repo, "checkout", "-q", "-b", "topic");
    commitFile(repo, "c.txt", "topic\n");
    git(repo, "checkout", "-q", "main");
    commitFile(repo, "d.txt", "main\n");

    const result = await executorIn(repo).merge("topic");

    expect(result).toEqual({ fastForward: false, upToDate: false });
    expect(git(repo, "log", "-1", "--format=%s")).toBe("Merge branch 'topic'");
  });

  it("reports a fast-forward without forcing a merge commit", async () => {
    git(repo, "checkout", "-q", "-b", "topic");
    commitFile(repo, "c.txt", "topic\n");
    git(repo, "checkout", "-q", "main");

    const result = await executorIn(repo).merge("topic");

    expect(result).toEqual({ fastForward: true, upToDate: false });
    expect(git(repo, "rev-parse", "HEAD")).toBe(git(repo, "rev-parse", "topic"));
  });

  it("reports an already-up-to-date merge", async () => {
    git(repo, "branch", "topic");
    expect(await executorIn(repo).merge("topic")).toEqual({ fastForward: false, upToDate: true });
  });

  it("surfaces git's own error for an unknown ref", async () => {
    const failure = await executorIn(repo)
      .merge("no-such-ref")
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(MergeConflictError);
  });

  it("names every unmerged path when the merge stops on conflicts", async () => {
    diverge(repo);

    const failure = await executorIn(repo)
      .merge("main")
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(MergeConflictError);
    const message = (failure as Error).message;
    expect(message).toContain("a.txt");
    expect(message).toContain("b.txt");
    expect(message).toContain("flight-rules git merge --continue");
  });

  it("refuses to continue while paths remain unmerged, then completes once staged", async () => {
    diverge(repo);
    const executor = executorIn(repo);
    await executor.merge("main").catch(() => undefined);

    await expect(executor.continueMerge()).rejects.toBeInstanceOf(MergeConflictError);

    writeFileSync(join(repo, "a.txt"), "resolved\n");
    writeFileSync(join(repo, "b.txt"), "resolved\n");
    git(repo, "add", "a.txt", "b.txt");
    await executor.continueMerge();

    expect(git(repo, "log", "-1", "--format=%s")).toBe("Merge branch 'main' into topic");
    expect(git(repo, "rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(3);
  });

  it("refuses to continue when no merge is in progress", async () => {
    await expect(executorIn(repo).continueMerge()).rejects.toBeInstanceOf(NoMergeInProgressError);
  });

  it("detects and finishes a conflicted merge inside a linked worktree", async () => {
    diverge(repo);
    git(repo, "checkout", "-q", "main");
    const worktree = join(root, "wt");
    git(repo, "worktree", "add", "-q", worktree, "topic");
    const executor = executorIn(worktree);

    await expect(executor.merge("main")).rejects.toBeInstanceOf(MergeConflictError);
    await expect(executor.continueMerge()).rejects.toBeInstanceOf(MergeConflictError);

    writeFileSync(join(worktree, "a.txt"), "resolved\n");
    writeFileSync(join(worktree, "b.txt"), "resolved\n");
    git(worktree, "add", "a.txt", "b.txt");
    await executor.continueMerge();

    expect(git(worktree, "rev-list", "--parents", "-n", "1", "HEAD").split(" ")).toHaveLength(3);
  });
});
