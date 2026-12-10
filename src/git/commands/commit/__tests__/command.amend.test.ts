import { execFileSync } from "node:child_process";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

const realHead = (): string =>
  execFileSync("git", ["-C", process.cwd(), "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

let headBefore: string;
beforeEach(() => {
  headBefore = realHead();
});
afterEach(() => {
  expect(realHead(), "a test amended the real repository HEAD").toBe(headBefore);
});

const fullMessage = ["--type", "feat", "--scope", "cli", "--description", "add thing"];

describe("git commit --all and --amend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("AI_AGENT", "");
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  it("passes --all through to the executor", async () => {
    const executor = makeMockExecutor();
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["commit", ...fullMessage, "--all"]);
    expect(executor.commit).toHaveBeenCalledWith(
      expect.objectContaining({ all: true, amend: false, files: [] }),
    );
  });

  it("rejects --all with --file before any git call", async () => {
    const executor = makeMockExecutor();
    await expect(
      run(executor, ["commit", ...fullMessage, "--all", "--file", "a.ts"]),
    ).rejects.toThrow(CommanderError);
    expect(executor.stage).not.toHaveBeenCalled();
    expect(executor.commit).not.toHaveBeenCalled();
  });

  it("amends with no message flags, keeping HEAD's message", async () => {
    const executor = makeMockExecutor();
    const writes: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      writes.push(String(chunk));
      return true;
    });
    await run(executor, ["commit", "--amend"]);
    expect(executor.amendSafety).toHaveBeenCalledOnce();
    expect(executor.commit).toHaveBeenCalledWith({ amend: true, all: false, files: [] });
    expect(JSON.parse(writes[0] ?? "")).toEqual({
      sha: "abc123",
      message: "feat(cli): previous\n\nFlight-Rules-Version: 1.0.0",
      amended: true,
    });
  });

  it("rebuilds the message when amending with the full set of message flags", async () => {
    const executor = makeMockExecutor();
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["commit", "--amend", ...fullMessage]);
    expect(executor.commit).toHaveBeenCalledWith({
      message: "feat(cli): add thing\n\nFlight-Rules-Version: 1.2.3",
      all: false,
      amend: true,
      files: [],
    });
  });

  it.each([
    [["--amend", "--type", "feat"]],
    [["--amend", "--body", "why"]],
    [["--amend", "--footer", "Reviewed-By: alice"]],
    [["--amend", "--scope", "cli", "--description", "add thing"]],
  ])("fails %j before any git call when the message flags are partial", async (args) => {
    const executor = makeMockExecutor();
    await expect(run(executor, ["commit", ...args])).rejects.toThrow(CommanderError);
    expect(executor.amendSafety).not.toHaveBeenCalled();
    expect(executor.commit).not.toHaveBeenCalled();
  });

  it("refuses an unsafe amend with the executor's reason, and --force skips the check", async () => {
    const executor = makeMockExecutor();
    vi.mocked(executor.amendSafety).mockResolvedValue("cannot amend: HEAD is already on a remote branch");
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await expect(run(executor, ["commit", "--amend"])).rejects.toThrow(/already on a remote/);
    expect(executor.commit).not.toHaveBeenCalled();

    vi.mocked(executor.amendSafety).mockClear();
    await run(executor, ["commit", "--amend", "--force"]);
    expect(executor.amendSafety).not.toHaveBeenCalled();
    expect(executor.commit).toHaveBeenCalledOnce();
  });

  it("rebuilds the message on a forced amend with message flags", async () => {
    const executor = makeMockExecutor();
    vi.mocked(executor.amendSafety).mockResolvedValue("cannot amend: published");
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(executor, ["commit", "--amend", "--force", ...fullMessage]);
    expect(executor.commit).toHaveBeenCalledWith(
      expect.objectContaining({ amend: true, message: expect.stringContaining("feat(cli): add thing") }),
    );
  });

  it("still requires type, scope and description without --amend", async () => {
    const executor = makeMockExecutor();
    await expect(run(executor, ["commit"])).rejects.toThrow(CommanderError);
    expect(executor.commit).not.toHaveBeenCalled();
  });
});
