import { describe, it, expect, vi, beforeEach } from "vitest";
import { CommanderError } from "commander";
import type { GitExecutor } from "../../../git-executor/git-executor.js";
import { createGitCommand } from "../command.js";
import { createGitCommandRegistry } from "../../../../operations/__tests__/git-command-registry.js";

vi.mock("node:fs", () => ({
  readFileSync: vi.fn().mockReturnValue(JSON.stringify({ version: "1.2.3" })),
  realpathSync: vi.fn((path: string) => path),
}));

const makeMockExecutor = (): GitExecutor => ({
  stage: vi.fn().mockResolvedValue(undefined),
  commit: vi.fn().mockResolvedValue(undefined),
  getHeadMessage: vi.fn().mockResolvedValue("feat(cli): previous\n\nFlight-Rules-Version: 1.0.0"),
  amendSafety: vi.fn().mockResolvedValue(undefined),
  getCommitSha: vi.fn().mockResolvedValue("abc123"),
  checkout: vi.fn().mockResolvedValue("feat/25-sample"),
  startBranch: vi.fn().mockResolvedValue({ branch: "feat/25-sample", renamedFrom: null }),
  getCurrentBranch: vi.fn().mockResolvedValue("feat/25-sample"),
  push: vi.fn().mockResolvedValue(undefined),
  merge: vi.fn().mockResolvedValue({ fastForward: false, upToDate: false }),
  continueMerge: vi.fn().mockResolvedValue(undefined),
  fetch: vi.fn().mockResolvedValue(undefined),
  worktreeAdd: vi.fn().mockResolvedValue(undefined),
  worktreeCheckout: vi.fn().mockResolvedValue(undefined),
  worktreeRemove: vi.fn().mockResolvedValue(undefined),
  worktreePrune: vi.fn().mockResolvedValue(undefined),
  worktreeList: vi.fn().mockResolvedValue([]),
  isClean: vi.fn().mockResolvedValue(true),
  unpushedCommits: vi.fn().mockResolvedValue(0),
  changedPaths: vi.fn().mockResolvedValue([]),
  isIgnored: vi.fn().mockResolvedValue(false),
  abandonBranch: vi.fn().mockResolvedValue(undefined),
});

const run = (executor: GitExecutor, args: string[]) =>
  createGitCommand(createGitCommandRegistry(executor), () => executor).parseAsync(args, { from: "user" });

describe("git commit command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("stages files, commits, and outputs JSON", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.stubEnv("AI_AGENT", "");
    await run(executor, [
      "commit",
      "--file",
      "src/foo.ts",
      "--type",
      "feat",
      "--scope",
      "cli",
      "--description",
      "add thing",
    ]);
    expect(vi.mocked(executor.stage)).toHaveBeenCalledWith(["src/foo.ts"]);
    expect(vi.mocked(executor.commit)).toHaveBeenCalledOnce();
    expect(vi.mocked(executor.commit)).toHaveBeenCalledWith({
      message: expect.any(String),
      all: false,
      amend: false,
      files: ["src/foo.ts"],
    });
    expect(output).toHaveBeenCalledWith(expect.stringContaining('"sha":"abc123"') as string);
    output.mockRestore();
  });

  it("routes commit arguments through the shared operation registry", async () => {
    const executor = makeMockExecutor();
    const registry = createGitCommandRegistry(executor);
    const invoke = vi.spyOn(registry, "invoke");
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.stubEnv("AI_AGENT", "");

    await createGitCommand(registry, () => executor).parseAsync(
      [
        "commit",
        "--file",
        "src/foo.ts",
        "--type",
        "feat",
        "--scope",
        "cli",
        "--description",
        "add thing",
      ],
      { from: "user" },
    );

    expect(invoke).toHaveBeenCalledWith(
      "git-commit",
      expect.objectContaining({
        type: "feat",
        scope: "cli",
        description: "add thing",
        files: ["src/foo.ts"],
      }),
    );
    output.mockRestore();
  });

  it("collects multiple --file flags into an array", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.stubEnv("AI_AGENT", "");
    await run(executor, [
      "commit",
      "--file",
      "src/foo.ts",
      "--file",
      "src/bar.ts",
      "--type",
      "feat",
      "--scope",
      "cli",
      "--description",
      "add thing",
    ]);
    expect(vi.mocked(executor.stage)).toHaveBeenCalledWith(["src/foo.ts", "src/bar.ts"]);
    expect(vi.mocked(executor.commit)).toHaveBeenCalledWith({
      message: expect.any(String),
      all: false,
      amend: false,
      files: ["src/foo.ts", "src/bar.ts"],
    });
    output.mockRestore();
  });

  it("passes the same paths to commit so only they land, even with no --file", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.stubEnv("AI_AGENT", "");
    await run(executor, [
      "commit",
      "--type",
      "feat",
      "--scope",
      "cli",
      "--description",
      "add thing",
    ]);
    expect(vi.mocked(executor.stage)).toHaveBeenCalledWith([]);
    expect(vi.mocked(executor.commit)).toHaveBeenCalledWith({
      message: expect.any(String),
      all: false,
      amend: false,
      files: [],
    });
    output.mockRestore();
  });

  it("rejects commit when --type is missing", async () => {
    const executor = makeMockExecutor();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(
      run(executor, [
        "commit",
        "--file",
        "src/foo.ts",
        "--scope",
        "cli",
        "--description",
        "add thing",
      ]),
    ).rejects.toThrow(CommanderError);
    expect(vi.mocked(executor.commit)).not.toHaveBeenCalled();
    errOutput.mockRestore();
  });

  it("rejects commit when --scope is missing", async () => {
    const executor = makeMockExecutor();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(
      run(executor, [
        "commit",
        "--file",
        "src/foo.ts",
        "--type",
        "feat",
        "--description",
        "add thing",
      ]),
    ).rejects.toThrow(CommanderError);
    errOutput.mockRestore();
  });

  it("rejects commit when --description is missing", async () => {
    const executor = makeMockExecutor();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(
      run(executor, ["commit", "--file", "src/foo.ts", "--type", "feat", "--scope", "cli"]),
    ).rejects.toThrow(CommanderError);
    errOutput.mockRestore();
  });

  it("rejects an unknown git subcommand", async () => {
    const executor = makeMockExecutor();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(
      createGitCommand(createGitCommandRegistry(executor), () => executor)
        .exitOverride()
        .parseAsync(["bogus"], { from: "user" }),
    ).rejects.toThrow(CommanderError);
    errOutput.mockRestore();
  });
});

describe("git checkout command", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a semantic branch and outputs the branch name as JSON", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["checkout", "--type", "feat", "--scope", "25", "--description", "sample"]);
    expect(vi.mocked(executor.startBranch)).toHaveBeenCalledWith(
      { type: "feat", scope: "25", description: "sample" },
      undefined,
    );
    expect(output).toHaveBeenCalledWith(
      expect.stringContaining('"branch":"feat/25-sample"') as string,
    );
    output.mockRestore();
  });

  it("passes --from as the base branch for stacking", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, [
      "checkout",
      "--type",
      "feat",
      "--scope",
      "25",
      "--from",
      "feat/22-research-agent",
    ]);
    expect(vi.mocked(executor.startBranch)).toHaveBeenCalledWith(
      { type: "feat", scope: "25" },
      "feat/22-research-agent",
    );
    output.mockRestore();
  });

  it("rejects checkout when --scope is missing", async () => {
    const executor = makeMockExecutor();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(run(executor, ["checkout", "--type", "feat"])).rejects.toThrow(CommanderError);
    expect(vi.mocked(executor.startBranch)).not.toHaveBeenCalled();
    errOutput.mockRestore();
  });
});

describe("git push command", () => {
  it("resolves the branch from HEAD and sets upstream by default", async () => {
    const executor = makeMockExecutor();
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["push"]);
    expect(executor.getCurrentBranch).toHaveBeenCalled();
    expect(executor.push).toHaveBeenCalledWith({
      branch: "feat/25-sample",
      remote: "origin",
      setUpstream: true,
      force: false,
    });
    expect(write).toHaveBeenCalledWith(expect.stringContaining('"branch":"feat/25-sample"') as string);
    write.mockRestore();
  });

  it("honours --remote and --no-set-upstream", async () => {
    const executor = makeMockExecutor();
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["push", "--remote", "upstream", "--no-set-upstream"]);
    expect(executor.push).toHaveBeenCalledWith({
      branch: "feat/25-sample",
      remote: "upstream",
      setUpstream: false,
      force: false,
    });
  });

  it("passes --force through to the executor", async () => {
    const executor = makeMockExecutor();
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await createGitCommand(createGitCommandRegistry(executor), () => executor).parseAsync(["push", "--force"], {
      from: "user",
    });
    expect(executor.push).toHaveBeenCalledWith({
      branch: "feat/25-sample",
      remote: "origin",
      setUpstream: true,
      force: true,
    });
  });
});

describe("git merge command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("merges a ref and prints one JSON line", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["merge", "origin/main"]);
    expect(vi.mocked(executor.merge)).toHaveBeenCalledWith("origin/main", expect.any(Function));
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        ref: "origin/main",
        sha: "abc123",
        fastForward: false,
        upToDate: false,
        continued: false,
      }) + "\n",
    );
    output.mockRestore();
  });

  it("continues a merge with --continue", async () => {
    const executor = makeMockExecutor();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["merge", "--continue"]);
    expect(vi.mocked(executor.continueMerge)).toHaveBeenCalledOnce();
    output.mockRestore();
  });

  it.each([[["merge", "origin/main", "--continue"]], [["merge"]]])(
    "rejects %j before any git call",
    async (args) => {
      const executor = makeMockExecutor();
      await expect(run(executor, args)).rejects.toThrow(/exactly one/);
      expect(vi.mocked(executor.merge)).not.toHaveBeenCalled();
      expect(vi.mocked(executor.continueMerge)).not.toHaveBeenCalled();
      expect(vi.mocked(executor.getCurrentBranch)).not.toHaveBeenCalled();
    },
  );

  it("rejects a detached HEAD", async () => {
    const executor = makeMockExecutor();
    vi.mocked(executor.getCurrentBranch).mockResolvedValue("HEAD");
    await expect(run(executor, ["merge", "main"])).rejects.toThrow(/detached HEAD/);
    expect(vi.mocked(executor.merge)).not.toHaveBeenCalled();
  });
});
