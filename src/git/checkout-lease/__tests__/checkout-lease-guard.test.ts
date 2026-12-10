import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RepositoryLeaseStore } from "../../repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../repository-lease/session-lease-holders.js";
import { checkoutLeaseTtlMs } from "../../repository-lease/repository-lease.schema.js";
import { CheckoutLeaseHeldError } from "../checkout-lease-errors.js";
import { CheckoutLeaseGuard } from "../checkout-lease-guard.js";

const directories: string[] = [];
const temporary = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-checkout-lease-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  vi.useRealTimers();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const holders = new SessionLeaseHolders({ host: "host-a" });
const key = { kind: "checkout" } as const;

const setup = () => {
  const repository = temporary();
  execFileSync("git", ["init", "--quiet"], { cwd: repository });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "root"], { cwd: repository });
  const leases = new RepositoryLeaseStore();
  const guardFor = (sessionId: string) => new CheckoutLeaseGuard({ leases, holders, env: { CLAUDE_CODE_SESSION_ID: sessionId } });
  return { repository, leases, guardFor };
};

describe("CheckoutLeaseGuard", () => {
  it("holds the checkout lease while the command runs in the main checkout, and releases it after", async () => {
    const { repository, leases, guardFor } = setup();

    await guardFor("s1").run(repository, () => {
      expect(leases.read(repository, key)?.holder).toEqual(holders.forSession("claude-code", "s1"));
      return Promise.resolve();
    });

    expect(leases.read(repository, key)).toBeUndefined();
  });

  it("keeps renewing the lease while a command outlasts its lifetime, then releases it when the command ends", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { repository, leases, guardFor } = setup();
    let finish: () => void = () => undefined;
    const running = guardFor("s1").run(repository, () => new Promise<void>((resolve) => (finish = resolve)));

    for (let elapsed = 0; elapsed < 3 * checkoutLeaseTtlMs; elapsed += 10_000) {
      vi.advanceTimersByTime(10_000);
      expect(leases.acquire(repository, key, holders.forSession("codex", "s2"), 60_000).acquired).toBe(false);
    }

    finish();
    await running;

    expect(leases.read(repository, key)).toBeUndefined();
  });

  it("releases the lease when the command fails", async () => {
    const { repository, leases, guardFor } = setup();

    await expect(guardFor("s1").run(repository, () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");

    expect(leases.read(repository, key)).toBeUndefined();
  });

  it("fails without running the command when another live session holds the lease, naming the holder", async () => {
    const { repository, leases, guardFor } = setup();
    leases.acquire(repository, key, holders.forSession("codex", "s2"), 60_000);
    let ran = false;

    const attempt = guardFor("s1").run(repository, () => {
      ran = true;
      return Promise.resolve();
    });

    await expect(attempt).rejects.toThrow(CheckoutLeaseHeldError);
    await expect(attempt).rejects.toThrow("session s2 (harness codex, host host-a)");
    expect(ran).toBe(false);
    expect(leases.read(repository, key)?.holder.sessionId).toBe("s2");
  });

  it("does not touch the checkout lease in a linked worktree", async () => {
    const { repository, leases, guardFor } = setup();
    const worktree = join(temporary(), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", worktree], { cwd: repository });
    leases.acquire(repository, key, holders.forSession("codex", "s2"), 60_000);
    let ran = false;

    await guardFor("s1").run(worktree, () => {
      ran = true;
      return Promise.resolve();
    });

    expect(ran).toBe(true);
    expect(leases.read(repository, key)?.holder.sessionId).toBe("s2");
  });

  it("runs the command outside a repository without a lease", async () => {
    const { guardFor } = setup();
    let ran = false;

    await guardFor("s1").run(temporary(), () => {
      ran = true;
      return Promise.resolve();
    });

    expect(ran).toBe(true);
  });
});
