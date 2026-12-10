import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GitCommonDirReader } from "../git-common-dir-reader.js";

const directories: string[] = [];
const temporary = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-common-dir-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe("GitCommonDirReader", () => {
  it("finds the git directory from the top level and from a subdirectory", () => {
    const repository = temporary();
    execFileSync("git", ["init", "--quiet"], { cwd: repository });
    mkdirSync(join(repository, "a", "b"), { recursive: true });

    expect(new GitCommonDirReader().find(repository)).toBe(join(repository, ".git"));
    expect(new GitCommonDirReader().find(join(repository, "a", "b"))).toBe(join(repository, ".git"));
  });

  it("finds the main checkout's git directory from a linked worktree", () => {
    const repository = temporary();
    execFileSync("git", ["init", "--quiet"], { cwd: repository });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "root"], { cwd: repository });
    const worktree = join(temporary(), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", worktree], { cwd: repository });
    const expected = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: worktree, encoding: "utf-8" }).trim();

    expect(new GitCommonDirReader().find(worktree)).toBe(expected);
  });

  it("returns undefined outside a repository and for a relative path", () => {
    expect(new GitCommonDirReader().find(temporary())).toBeUndefined();
    expect(new GitCommonDirReader().find("relative")).toBeUndefined();
  });
});
