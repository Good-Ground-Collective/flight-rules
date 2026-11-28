import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForceGrantRepositoryError } from "../force-grant-errors.js";
import { GitDirForceGrantStore } from "../git-dir-force-grant-store.js";

const git = (cwd: string, ...args: string[]): void => {
  execFileSync("git", args, { cwd, stdio: "ignore" });
};

describe("GitDirForceGrantStore", () => {
  let root: string;
  let repo: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "force-grant-")));
    repo = join(root, "repo");
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    git(repo, "config", "user.name", "t");
    git(repo, "config", "user.email", "t@t");
    git(repo, "commit", "-q", "--allow-empty", "-m", "init");
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(root, { recursive: true, force: true });
  });

  it("stores the grant in the common git dir with an expiry", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    const store = new GitDirForceGrantStore({ cwd: repo });
    const expiresAt = store.grant(4);

    expect(expiresAt.toISOString()).toBe("2026-01-01T04:00:00.000Z");
    expect(store.path()).toBe(join(repo, ".git", "flight-rules", "force-grant.json"));
    expect(existsSync(store.path())).toBe(true);
    expect(store.isLive()).toBe(true);
  });

  it("lapses once the expiry passes", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    const store = new GitDirForceGrantStore({ cwd: repo });
    store.grant(1);

    vi.setSystemTime(new Date("2026-01-01T01:00:01Z"));
    expect(store.isLive()).toBe(false);
  });

  it("is shared with a linked worktree", () => {
    const linked = join(root, "linked");
    git(repo, "worktree", "add", "-q", "-b", "topic", linked);
    new GitDirForceGrantStore({ cwd: repo }).grant(2);

    expect(new GitDirForceGrantStore({ cwd: linked }).isLive()).toBe(true);
  });

  it("revokes a live grant and reports whether one existed", () => {
    const store = new GitDirForceGrantStore({ cwd: repo });
    store.grant(2);

    expect(store.revoke()).toBe(true);
    expect(store.isLive()).toBe(false);
    expect(store.revoke()).toBe(false);
  });

  it("treats an unreadable grant as no grant", () => {
    const store = new GitDirForceGrantStore({ cwd: repo });
    store.grant(2);
    writeFileSync(store.path(), "not json");

    expect(store.isLive()).toBe(false);
  });

  it("treats a hand-written grant expiring more than 24 hours ahead as no grant", () => {
    const store = new GitDirForceGrantStore({ cwd: repo });
    store.grant(2);
    const inTwentyFiveHours = new Date(Date.now() + 25 * 3_600_000).toISOString();
    writeFileSync(store.path(), JSON.stringify({ expiresAt: inTwentyFiveHours }));

    expect(store.isLive()).toBe(false);
  });

  it("rejects hours outside 1 to 24", () => {
    const store = new GitDirForceGrantStore({ cwd: repo });

    expect(() => store.grant(0)).toThrow();
    expect(() => store.grant(25)).toThrow();
    expect(() => store.grant(1.5)).toThrow();
  });

  it("cannot grant outside a repository and reports no live grant", () => {
    const store = new GitDirForceGrantStore({ cwd: root });

    expect(() => store.grant(1)).toThrow(ForceGrantRepositoryError);
    expect(store.isLive()).toBe(false);
  });
});
