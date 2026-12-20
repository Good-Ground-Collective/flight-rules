import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NodeGitExecutor } from "../git-executor.js";

const makeExec = (stdout = "") => vi.fn().mockResolvedValue({ stdout, stderr: "" });

describe("NodeGitExecutor.stage", () => {
  it("binds each subprocess to its launch checkout and environment", async () => {
    const exec = makeExec("main\n");
    const executor = new NodeGitExecutor({
      cwd: "/launch/repository",
      env: { MARKER: "launch-value" },
      execFile: exec,
    });
    await executor.getCurrentBranch();
    expect(exec).toHaveBeenCalledWith("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: "/launch/repository",
      env: { MARKER: "launch-value" },
    });
  });

  it("calls git add -- with provided files", async () => {
    const exec = makeExec("listed\n");
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.stage(["src/foo.ts", "src/bar.ts"]);
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["add", "--", "src/foo.ts", "src/bar.ts"],
      expect.any(Object),
    );
  });

  it("does nothing when files array is empty", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.stage([]);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe("NodeGitExecutor.commit", () => {
  const argvFor = async (spec: Parameters<NodeGitExecutor["commit"]>[0]) => {
    const exec = makeExec();
    await new NodeGitExecutor({ execFile: exec }).commit(spec);
    return exec.mock.calls[0]?.[1] as string[];
  };

  it("restricts the commit to the named paths with --only", async () => {
    expect(
      await argvFor({ message: "feat(scope): description", files: ["src/foo.ts", "src/bar.ts"] }),
    ).toEqual([
      "commit",
      "--cleanup=whitespace",
      "-m",
      "feat(scope): description",
      "--only",
      "--",
      "src/foo.ts",
      "src/bar.ts",
    ]);
  });

  it("commits the whole index rather than passing --only with an empty pathspec", async () => {
    expect(await argvFor({ message: "feat(scope): description", files: [] })).toEqual([
      "commit",
      "--cleanup=whitespace",
      "-m",
      "feat(scope): description",
    ]);
  });

  it("passes -a for --all", async () => {
    expect(await argvFor({ message: "m1", all: true })).toEqual([
      "commit",
      "--cleanup=whitespace",
      "-a",
      "-m",
      "m1",
    ]);
  });

  it("reuses HEAD's message with --amend --no-edit when no message is given", async () => {
    expect(await argvFor({ amend: true })).toEqual([
      "commit",
      "--cleanup=whitespace",
      "--amend",
      "--no-edit",
    ]);
  });

  it("combines --amend with -a or --only paths", async () => {
    expect(await argvFor({ amend: true, all: true })).toEqual([
      "commit",
      "--cleanup=whitespace",
      "-a",
      "--amend",
      "--no-edit",
    ]);
    expect(await argvFor({ amend: true, files: ["a.txt"] })).toEqual([
      "commit",
      "--cleanup=whitespace",
      "--amend",
      "--no-edit",
      "--only",
      "--",
      "a.txt",
    ]);
  });

  it("rebuilds the message with --amend -m", async () => {
    expect(await argvFor({ amend: true, message: "fix(x): y" })).toEqual([
      "commit",
      "--cleanup=whitespace",
      "--amend",
      "-m",
      "fix(x): y",
    ]);
  });

  it("rejects a missing message unless amending, and --all with files, before any git call", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await expect(executor.commit({})).rejects.toThrow(/message is required/);
    await expect(executor.commit({ message: "m1", all: true, files: ["a"] })).rejects.toThrow(
      /--all/,
    );
    expect(exec).not.toHaveBeenCalled();
  });
});

const gitVariablesThatRedirectCwd = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_NAMESPACE", "GIT_PREFIX"];
const userLevelStripCleanupArgs = ["config", "commit.cleanup", "strip"];

describe("NodeGitExecutor.commit against a real repository", () => {
  let dir: string;
  const git = promisify(execFile);
  const inRepo = (file: string, args: readonly string[]) => git(file, [...args], { cwd: dir });

  beforeEach(async () => {
    for (const name of gitVariablesThatRedirectCwd) {
      vi.stubEnv(name, undefined);
    }
    dir = mkdtempSync(join(tmpdir(), "fr-git-"));
    await inRepo("git", ["init", "-q"]);
    await inRepo("git", ["config", "user.email", "test@example.com"]);
    await inRepo("git", ["config", "user.name", "Test"]);
    await inRepo("git", userLevelStripCleanupArgs);
    writeFileSync(join(dir, "a.txt"), "a\n");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("records a multi-paragraph markdown body verbatim, # lines included", async () => {
    const message = [
      "feat(KAN-1): add thing",
      "",
      "## Why",
      "",
      "The old path dropped data.",
      "",
      "- first point",
      "- second point",
      "",
      "Flight-Rules-Version: 1.2.3",
    ].join("\n");
    const executor = new NodeGitExecutor({ cwd: dir });
    await executor.stage(["a.txt"]);
    await executor.commit({ message, files: ["a.txt"] });
    const { stdout } = await inRepo("git", ["log", "-1", "--format=%B"]);
    expect(stdout.trimEnd()).toBe(message);
  });

  const seedCommit = async () => {
    const executor = new NodeGitExecutor({ cwd: dir });
    await executor.stage(["a.txt"]);
    await executor.commit({ message: "feat(KAN-1): seed\n\n## Why\n\nkept" , files: ["a.txt"] });
    return executor;
  };

  it("keeps # lines in a reused message under commit.cleanup=strip", async () => {
    const executor = await seedCommit();
    writeFileSync(join(dir, "a.txt"), "changed\n");
    await executor.commit({ amend: true, all: true });
    expect(await executor.getHeadMessage()).toBe("feat(KAN-1): seed\n\n## Why\n\nkept");
  });

  it("amends only the named paths and leaves HEAD's other changes in place", async () => {
    const executor = await seedCommit();
    writeFileSync(join(dir, "b.txt"), "b\n");
    await inRepo("git", ["add", "b.txt"]);
    await executor.commit({ message: "feat(KAN-1): add b", files: ["b.txt"] });
    writeFileSync(join(dir, "a.txt"), "changed\n");
    await inRepo("git", ["add", "a.txt"]);
    await executor.commit({ amend: true, files: ["a.txt"] });
    const { stdout: files } = await inRepo("git", ["show", "--name-only", "--format=", "HEAD"]);
    expect(files.trim().split("\n").sort()).toEqual(["a.txt", "b.txt"]);
    const { stdout: count } = await inRepo("git", ["rev-list", "--count", "HEAD"]);
    expect(count.trim()).toBe("2");
  });

  it("commits tracked changes with --all but not untracked files", async () => {
    const executor = await seedCommit();
    writeFileSync(join(dir, "a.txt"), "changed\n");
    writeFileSync(join(dir, "untracked.txt"), "u\n");
    await executor.commit({ message: "fix(KAN-1): tracked only", all: true });
    const { stdout } = await inRepo("git", ["show", "--name-only", "--format=", "HEAD"]);
    expect(stdout.trim()).toBe("a.txt");
  });

  it("commits deletions made with rm and git rm alongside edits, scoped to the named paths", async () => {
    mkdirSync(join(dir, "d"));
    for (const path of ["b.txt", "e.txt", "d/c.txt", "kept.txt"]) writeFileSync(join(dir, path), "seed\n");
    await inRepo("git", ["add", "."]);
    await inRepo("git", ["commit", "-q", "-m", "seed"]);
    await inRepo("git", ["rm", "-q", "b.txt"]);
    await inRepo("git", ["rm", "-rq", "d"]);
    rmSync(join(dir, "e.txt"));
    writeFileSync(join(dir, "a.txt"), "changed\n");
    writeFileSync(join(dir, "new.txt"), "n\n");
    writeFileSync(join(dir, "kept.txt"), "staged elsewhere\n");
    await inRepo("git", ["add", "kept.txt"]);

    const executor = new NodeGitExecutor({ cwd: dir });
    const files = ["a.txt", "new.txt", "b.txt", "d", "e.txt"];
    await executor.stage(files);
    await executor.commit({ message: "fix(KAN-1): mixed", files });

    const { stdout } = await inRepo("git", ["show", "--name-status", "--format=", "HEAD"]);
    expect(stdout.trim().split("\n").sort()).toEqual(
      ["D\tb.txt", "D\td/c.txt", "D\te.txt", "M\ta.txt", "A\tnew.txt"].sort(),
    );
    const { stdout: status } = await inRepo("git", ["status", "--porcelain"]);
    expect(status.trim()).toBe("M  kept.txt");
  });

  it("refuses a path that matches nothing in HEAD, the index or the working tree", async () => {
    const executor = await seedCommit();
    await expect(executor.stage(["a.txt", "missing.txt"])).rejects.toThrow(
      /cannot stage missing\.txt: it matches nothing in HEAD, the index or the working tree/,
    );
  });

  it("refuses to amend when there is no commit yet", async () => {
    const executor = new NodeGitExecutor({ cwd: dir });
    expect(await executor.amendSafety()).toMatch(/no commit/);
  });

  it("allows amending an unpublished commit", async () => {
    const executor = await seedCommit();
    expect(await executor.amendSafety()).toBeUndefined();
  });

  it("refuses to amend a HEAD that is on a remote", async () => {
    const executor = await seedCommit();
    const bare = mkdtempSync(join(tmpdir(), "fr-git-bare-"));
    try {
      await inRepo("git", ["init", "-q", "--bare", bare]);
      await inRepo("git", ["remote", "add", "origin", bare]);
      await inRepo("git", ["push", "-q", "origin", "HEAD"]);
      await inRepo("git", ["fetch", "-q", "origin"]);
      expect(await executor.amendSafety()).toMatch(/remote/);
    } finally {
      rmSync(bare, { recursive: true, force: true });
    }
  });

  it("refuses to amend a merge commit", async () => {
    const executor = await seedCommit();
    await inRepo("git", ["checkout", "-q", "-b", "side"]);
    writeFileSync(join(dir, "side.txt"), "s\n");
    await inRepo("git", ["add", "side.txt"]);
    await inRepo("git", ["commit", "-q", "-m", "side"]);
    await inRepo("git", ["checkout", "-q", "-"]);
    writeFileSync(join(dir, "main.txt"), "m\n");
    await inRepo("git", ["add", "main.txt"]);
    await inRepo("git", ["commit", "-q", "-m", "main"]);
    await inRepo("git", ["merge", "-q", "--no-ff", "-m", "merge", "side"]);
    expect(await executor.amendSafety()).toMatch(/merge/);
  });
});

describe("NodeGitExecutor.getCommitSha", () => {
  it("returns trimmed output of git rev-parse HEAD", async () => {
    const exec = makeExec("abc123\n");
    const executor = new NodeGitExecutor({ execFile: exec });
    const sha = await executor.getCommitSha();
    expect(sha).toBe("abc123");
    expect(exec).toHaveBeenCalledWith("git", ["rev-parse", "HEAD"], expect.any(Object));
  });
});

describe("NodeGitExecutor.checkout", () => {
  it("builds a semantic branch name and creates it off current HEAD", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    const branch = await executor.checkout({
      type: "feat",
      scope: "25",
      description: "branch-naming",
    });
    expect(branch).toBe("feat/25-branch-naming");
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["checkout", "-b", "feat/25-branch-naming"],
      expect.any(Object),
    );
  });

  it("omits the description slug when not provided", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    const branch = await executor.checkout({ type: "fix", scope: "30" });
    expect(branch).toBe("fix/30");
    expect(exec).toHaveBeenCalledWith("git", ["checkout", "-b", "fix/30"], expect.any(Object));
  });

  it("branches off a given base when from is provided (stacking)", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.checkout(
      { type: "feat", scope: "25", description: "sample" },
      "feat/22-research-agent",
    );
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["checkout", "-b", "feat/25-sample", "feat/22-research-agent"],
      expect.any(Object),
    );
  });

  it("rejects a type outside the semantic set", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await expect(executor.checkout({ type: "banana", scope: "25" })).rejects.toThrow(/banana/);
    expect(exec).not.toHaveBeenCalled();
  });

  it("rejects an empty scope", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await expect(executor.checkout({ type: "feat", scope: "   " })).rejects.toThrow(/scope/);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe("NodeGitExecutor.getCurrentBranch", () => {
  it("returns the trimmed abbreviated ref", async () => {
    const exec = makeExec("feat/35-execute-work\n");
    const executor = new NodeGitExecutor({ execFile: exec });
    const branch = await executor.getCurrentBranch();
    expect(branch).toBe("feat/35-execute-work");
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["rev-parse", "--abbrev-ref", "HEAD"],
      expect.any(Object),
    );
  });
});

describe("NodeGitExecutor.push", () => {
  it("pushes to origin and sets upstream by default, matching the CLI", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.push({ branch: "feat/35-execute-work" });
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["push", "--set-upstream", "origin", "feat/35-execute-work"],
      expect.any(Object),
    );
  });

  it("omits --set-upstream when explicitly disabled", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.push({ branch: "feat/35-x", setUpstream: false });
    expect(exec).toHaveBeenCalledWith("git", ["push", "origin", "feat/35-x"], expect.any(Object));
  });

  it("pushes with --force-with-lease when forced and never a bare --force", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.push({ branch: "feat/35-x", force: true });
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["push", "--force-with-lease", "--set-upstream", "origin", "feat/35-x"],
      expect.any(Object),
    );
  });

  it("honours an explicit remote", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await executor.push({ branch: "feat/35-x", remote: "upstream" });
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["push", "--set-upstream", "upstream", "feat/35-x"],
      expect.any(Object),
    );
  });

  it("rejects a detached HEAD without shelling out", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await expect(executor.push({ branch: "HEAD" })).rejects.toThrow(/detached HEAD/);
    expect(exec).not.toHaveBeenCalled();
  });

  it("rejects an empty branch without shelling out", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec });
    await expect(executor.push({ branch: "" })).rejects.toThrow();
    expect(exec).not.toHaveBeenCalled();
  });
});

describe("NodeGitExecutor merge argv", () => {
  it("merges with --no-edit --no-commit and never forces --no-ff", async () => {
    const exec = vi.fn(async (_file: string, args: readonly string[]) => {
      if (args.includes("MERGE_HEAD")) throw new Error("no merge in progress");
      return { stdout: "abc\n", stderr: "" };
    });
    await new NodeGitExecutor({ execFile: exec }).merge("origin/main");
    expect(exec).toHaveBeenCalledWith(
      "git",
      ["merge", "--no-edit", "--no-commit", "--", "origin/main"],
      expect.any(Object),
    );
  });

  it("continues a merge with a bare commit --no-edit", async () => {
    const exec = vi.fn().mockResolvedValue({ stdout: "", stderr: "" });
    await new NodeGitExecutor({ execFile: exec }).continueMerge();
    expect(exec).toHaveBeenCalledWith("git", ["commit", "--no-edit"], expect.any(Object));
  });

  it("leaves the merge environment alone when git already has a committer identity", async () => {
    const exec = vi.fn(async (_file: string, args: readonly string[], options?: { env?: NodeJS.ProcessEnv }) => {
      if (args.includes("MERGE_HEAD")) throw new Error("no merge in progress");
      return { stdout: options === undefined ? "" : "abc\n", stderr: "" };
    });
    await new NodeGitExecutor({ execFile: exec, env: {} }).merge("origin/main");
    const call = exec.mock.calls.find((c) => c[1][0] === "merge");
    expect(call?.[2]?.env).not.toHaveProperty("GIT_COMMITTER_NAME");
  });

  it("gives the merge a stand-in committer when git has no identity", async () => {
    const exec = vi.fn(async (_file: string, args: readonly string[], options?: { env?: NodeJS.ProcessEnv }) => {
      if (args[0] === "var" && args[1] === "GIT_COMMITTER_IDENT") throw new Error("no identity");
      if (args.includes("MERGE_HEAD")) throw new Error("no merge in progress");
      return { stdout: options === undefined ? "" : "abc\n", stderr: "" };
    });
    await new NodeGitExecutor({ execFile: exec, env: {} }).merge("origin/main");
    const call = exec.mock.calls.find((c) => c[1][0] === "merge");
    expect(call?.[2]?.env).toMatchObject({
      GIT_COMMITTER_NAME: "flight-rules",
      GIT_COMMITTER_EMAIL: "flight-rules@users.noreply.github.com",
    });
  });
});

describe("NodeGitExecutor identity environment", () => {
  const identity = { name: "bot[bot]", email: "1+bot[bot]@users.noreply.github.com" };

  it("sets the author and committer variables for a commit only", async () => {
    const exec = makeExec();
    const executor = new NodeGitExecutor({ execFile: exec, env: { MARKER: "kept" } });
    await executor.commit({ message: "m", identity });
    expect(exec.mock.calls[0]?.[2].env).toEqual({
      MARKER: "kept",
      GIT_AUTHOR_NAME: identity.name,
      GIT_AUTHOR_EMAIL: identity.email,
      GIT_COMMITTER_NAME: identity.name,
      GIT_COMMITTER_EMAIL: identity.email,
    });
    await executor.commit({ message: "m" });
    expect(exec.mock.calls[1]?.[2].env).toEqual({ MARKER: "kept" });
  });

  it("never gives push or fetch the identity variables", async () => {
    const exec = makeExec("main\n");
    const executor = new NodeGitExecutor({ execFile: exec, env: { MARKER: "kept" } });
    await executor.commit({ message: "m", identity });
    await executor.push({ branch: "main" });
    await executor.fetch("origin", "main");
    for (const call of exec.mock.calls.slice(1)) expect(call[2].env).toEqual({ MARKER: "kept" });
  });
});
