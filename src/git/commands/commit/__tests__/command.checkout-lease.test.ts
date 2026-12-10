import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGitCommandRegistry } from "../../../../operations/__tests__/git-command-registry.js";
import { RepositoryLeaseStore } from "../../../repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../../repository-lease/session-lease-holders.js";
import { CheckoutLeaseGuard } from "../../../checkout-lease/checkout-lease-guard.js";
import { CheckoutLeaseHeldError } from "../../../checkout-lease/checkout-lease-errors.js";
import type { GitExecutor } from "../../../git-executor/git-executor.js";
import { createGitCommand } from "../command.js";

const directories: string[] = [];
const temporary = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-git-lease-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const holders = new SessionLeaseHolders({ host: "host-a" });
const key = { kind: "checkout" } as const;

const executor = (observe: () => void): GitExecutor => ({
  stage: vi.fn().mockResolvedValue(undefined),
  commit: vi.fn().mockImplementation(() => {
    observe();
    return Promise.resolve();
  }),
  getHeadMessage: vi.fn().mockResolvedValue("m"),
  amendSafety: vi.fn().mockResolvedValue(undefined),
  getCommitSha: vi.fn().mockResolvedValue("abc123"),
  checkout: vi.fn().mockResolvedValue("feat/1-x"),
  startBranch: vi.fn().mockImplementation(() => {
    observe();
    return Promise.resolve({ branch: "feat/1-x", renamedFrom: null });
  }),
  getCurrentBranch: vi.fn().mockResolvedValue("feat/1-x"),
  push: vi.fn().mockImplementation(() => {
    observe();
    return Promise.resolve();
  }),
  merge: vi.fn().mockImplementation(() => {
    observe();
    return Promise.resolve({ fastForward: false, upToDate: false });
  }),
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

const commands: { name: string; args: string[] }[] = [
  { name: "commit", args: ["commit", "--type", "feat", "--scope", "x", "--description", "add thing"] },
  { name: "checkout", args: ["checkout", "--type", "feat", "--scope", "1", "--description", "x"] },
  { name: "push", args: ["push"] },
  { name: "merge", args: ["merge", "main"] },
];

const setup = () => {
  const repository = temporary();
  execFileSync("git", ["init", "--quiet"], { cwd: repository });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "root"], { cwd: repository });
  const leases = new RepositoryLeaseStore();
  const guard = new CheckoutLeaseGuard({ leases, holders, env: { CLAUDE_CODE_SESSION_ID: "s1" } });
  const run = (cwd: string, git: GitExecutor, args: string[]) => {
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    return createGitCommand(createGitCommandRegistry(git), () => git, guard).parseAsync(args, { from: "user" });
  };
  return { repository, leases, run };
};

describe("git commands and the checkout lease", () => {
  it.each(commands)("$name holds the checkout lease while it runs in the main checkout and releases it after", async ({ args }) => {
    const { repository, leases, run } = setup();
    let heldBy: string | undefined;
    const git = executor(() => {
      heldBy = leases.read(repository, key)?.holder.sessionId;
    });

    await run(repository, git, args);

    expect(heldBy).toBe("s1");
    expect(leases.read(repository, key)).toBeUndefined();
  });

  it.each(commands)("$name fails naming the holder when another live session holds the checkout lease", async ({ args }) => {
    const { repository, leases, run } = setup();
    leases.acquire(repository, key, holders.forSession("codex", "s2"), 60_000);
    const git = executor(() => undefined);

    const attempt = run(repository, git, args);

    await expect(attempt).rejects.toThrow(CheckoutLeaseHeldError);
    await expect(attempt).rejects.toThrow("session s2 (harness codex, host host-a)");
    expect(git.commit).not.toHaveBeenCalled();
    expect(git.push).not.toHaveBeenCalled();
    expect(git.merge).not.toHaveBeenCalled();
    expect(git.startBranch).not.toHaveBeenCalled();
  });

  it.each(commands)("$name in a linked worktree does not touch the checkout lease", async ({ args }) => {
    const { repository, leases, run } = setup();
    const worktree = join(temporary(), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", worktree], { cwd: repository });
    leases.acquire(repository, key, holders.forSession("codex", "s2"), 60_000);
    const git = executor(() => undefined);

    await run(worktree, git, args);

    expect(leases.read(repository, key)?.holder.sessionId).toBe("s2");
  });
});
