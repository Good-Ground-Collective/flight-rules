import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FlightRulesHome } from "../../../shared/flight-rules-home/flight-rules-home.js";
import { NodeGitExecutor } from "../../git-executor/git-executor.js";
import { RepositoryLeaseStore } from "../../repository-lease/repository-lease-store.js";
import type { LeaseHolder } from "../../repository-lease/repository-lease.schema.js";
import { GitDirWorktreeRegistry } from "../../worktree-registry/git-dir-worktree-registry.js";
import { SessionPresenceStore } from "../../../hooks/session-presence/session-presence-store.js";
import { RegistryWorktreeSweeper } from "../registry-worktree-sweeper.js";

const caller: LeaseHolder = { sessionId: "caller", harness: "claude-code", host: "h" };
const other: LeaseHolder = { sessionId: "other", harness: "claude-code", host: "h" };
const key = { kind: "scope", scope: "epic", id: "100" } as const;

describe("RegistryWorktreeSweeper against real repos", () => {
  let root: string;
  let main: string;
  let registry: GitDirWorktreeRegistry;
  let leases: RepositoryLeaseStore;
  let sessions: SessionPresenceStore;

  const git = (cwd: string, ...args: string[]): string =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
  const sweeper = (occupiedDirectories: string[] = [], trackerIdentity?: string): RegistryWorktreeSweeper =>
    new RegistryWorktreeSweeper({ repositoryRoot: main, registry, leases, sessions, occupiedDirectories, ...(trackerIdentity === undefined ? {} : { trackerIdentity }) });

  const addWorktree = async (ticket: string, mission?: { scope: string; id: string }): Promise<string> => {
    const path = join(main, ".claude", "worktrees", ticket);
    const branch = `feat/${ticket}-thing`;
    await new NodeGitExecutor({ cwd: main }).worktreeAdd(path, branch, "origin/main");
    registry.record({
      ticket,
      path,
      branch,
      base: "main",
      createdAt: "2026-12-01T00:00:00.000Z",
      ...(mission === undefined ? {} : { missionScope: mission.scope, missionId: mission.id }),
    });
    return path;
  };

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "fr-sweeper-")));
    main = join(root, "main");
    const origin = join(root, "origin.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
    execFileSync("git", ["init", "-q", "-b", "main", main]);
    git(main, "config", "user.name", "t");
    git(main, "config", "user.email", "t@t");
    git(main, "config", "commit.gpgsign", "false");
    git(main, "commit", "-q", "--allow-empty", "-m", "root");
    git(main, "remote", "add", "origin", origin);
    git(main, "push", "-q", "origin", "main");
    git(main, "fetch", "-q", "origin", "main");
    registry = new GitDirWorktreeRegistry({ cwd: main });
    leases = new RepositoryLeaseStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: join(root, "home") } }) });
    sessions = new SessionPresenceStore({ env: { XDG_STATE_HOME: join(root, "state") } });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("removes a clean worktree and forgets it", async () => {
    const path = await addWorktree("T-1");

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result).toEqual({ removed: [{ ticket: "T-1", path, branch: "feat/T-1-thing" }], parked: [], kept: [], skipped: [] });
    expect(existsSync(path)).toBe(false);
    expect(registry.list()).toEqual([]);
  });

  it("parks a dirty worktree, untracked files included, on a local branch that outlives the worktree", async () => {
    const path = await addWorktree("T-1");
    writeFileSync(join(path, "notes.txt"), "unverified");
    writeFileSync(join(root, "unrelated.txt"), "elsewhere");

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.removed).toHaveLength(1);
    expect(result.parked).toHaveLength(1);
    const parked = result.parked[0];
    expect(parked?.branch).toMatch(/^chore\/T-1-park-\d{14}$/);
    expect(parked?.parkedFrom).toBe("feat/T-1-thing");
    expect(existsSync(path)).toBe(false);
    expect(git(main, "show", `${parked?.branch ?? ""}:notes.txt`)).toBe("unverified");
    expect(git(main, "log", "-1", "--format=%s", parked?.branch ?? "")).toBe("chore(T-1): park unverified work");
    expect(git(main, "ls-remote", "--heads", "origin", parked?.branch ?? "")).toBe("");
  });

  it("parks modified tracked files and deletions too", async () => {
    const path = await addWorktree("T-1");
    writeFileSync(join(path, "a.txt"), "one");
    git(path, "add", "a.txt");
    git(path, "commit", "-q", "-m", "a");
    git(path, "push", "-q", "-u", "origin", "feat/T-1-thing");
    writeFileSync(join(path, "a.txt"), "two");

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(git(main, "show", `${result.parked[0]?.branch ?? ""}:a.txt`)).toBe("two");
    expect(result.kept).toEqual([]);
  });

  it("keeps a branch with unpushed commits while still removing its worktree", async () => {
    const path = await addWorktree("T-1");
    git(path, "commit", "-q", "--allow-empty", "-m", "work");

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.kept).toEqual([{ ticket: "T-1", branch: "feat/T-1-thing", unpushedCommits: 1 }]);
    expect(result.parked).toEqual([]);
    expect(existsSync(path)).toBe(false);
    expect(git(main, "rev-parse", "--verify", "feat/T-1-thing")).not.toBe("");
  });

  it("parks commits left on a detached HEAD so they stay reachable", async () => {
    const path = await addWorktree("T-1");
    git(path, "checkout", "-q", "--detach");
    git(path, "commit", "-q", "--allow-empty", "-m", "stray");
    const head = git(path, "rev-parse", "HEAD");

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.parked[0]?.branch).toMatch(/^chore\/T-1-park-/);
    expect(git(main, "rev-parse", result.parked[0]?.branch ?? "")).toBe(head);
  });

  it("skips a worktree whose mission lease another live session holds", async () => {
    const path = await addWorktree("T-1", { scope: "epic", id: "100" });
    leases.acquire(main, key, other, 60_000);

    const result = await sweeper().sweep({ mission: { scope: "epic", id: "100" } }, caller);

    expect(result.removed).toEqual([]);
    expect(result.skipped).toEqual([{ ticket: "T-1", path, reason: expect.stringContaining("session other") as unknown }]);
    expect(existsSync(path)).toBe(true);
    expect(registry.list()).toHaveLength(1);
  });

  describe("a mission lease in the flight-rules home", () => {
    const tracker = "github:acme/widgets";
    const homeKey = { kind: "scope", trackerIdentity: tracker, scope: "epic", id: "100" } as const;

    it("keeps the worktrees of a mission another live session holds, whether or not the tracker is known", async () => {
      const path = await addWorktree("T-1", { scope: "epic", id: "100" });
      leases.acquire(undefined, homeKey, other, 60_000);

      const known = await sweeper([], tracker).sweep({ mission: { scope: "epic", id: "100" } }, caller);
      const unknown = await sweeper().sweep({ mission: { scope: "epic", id: "100" } }, caller);

      expect(known.skipped).toEqual([{ ticket: "T-1", path, reason: expect.stringContaining("session other") as unknown }]);
      expect(unknown.skipped).toHaveLength(1);
      expect(existsSync(path)).toBe(true);
    });

    it("is not held against a sweep of the same scope and id under another tracker", async () => {
      await addWorktree("T-1", { scope: "epic", id: "100" });
      leases.acquire(undefined, { ...homeKey, trackerIdentity: "github:acme/other" }, other, 60_000);

      expect((await sweeper([], tracker).sweep({ mission: { scope: "epic", id: "100" } }, caller)).removed).toHaveLength(1);
    });

    it("keeps a worktree whose mission lease still lives in the git common directory, and one the caller holds is swept", async () => {
      await addWorktree("T-1", { scope: "epic", id: "100" });
      leases.acquire(main, key, other, 60_000);

      expect((await sweeper([], tracker).sweep({ mission: { scope: "epic", id: "100" } }, caller)).skipped).toHaveLength(1);

      leases.release(main, key, other);
      leases.acquire(main, key, caller, 60_000);
      expect((await sweeper([], tracker).sweep({ mission: { scope: "epic", id: "100" } }, caller)).removed).toHaveLength(1);
    });

    it("lets prune spare the live mission and sweep the unowned one", async () => {
      await addWorktree("T-1", { scope: "epic", id: "100" });
      await addWorktree("T-2", { scope: "epic", id: "200" });
      leases.acquire(undefined, homeKey, other, 60_000);

      const result = await sweeper([], tracker).prune(caller);

      expect(result.sweep.removed.map((entry) => entry.ticket)).toEqual(["T-2"]);
      expect(registry.list().map((record) => record.ticket)).toEqual(["T-1"]);
    });
  });

  it("sweeps worktrees of a mission whose lease the caller holds itself", async () => {
    await addWorktree("T-1", { scope: "epic", id: "100" });
    leases.acquire(main, key, caller, 60_000);

    expect((await sweeper().sweep({ mission: { scope: "epic", id: "100" } }, caller)).removed).toHaveLength(1);
  });

  it("matches worktrees by mission and leaves other missions and tickets alone", async () => {
    await addWorktree("T-1", { scope: "epic", id: "100" });
    await addWorktree("T-2", { scope: "epic", id: "200" });
    await addWorktree("T-3");

    const result = await sweeper().sweep({ mission: { scope: "epic", id: "100" } }, caller);

    expect(result.removed.map((entry) => entry.ticket)).toEqual(["T-1"]);
    expect(registry.list().map((record) => record.ticket)).toEqual(["T-2", "T-3"]);
  });

  it("never removes a worktree another live session is working in, even with no lease and from a process started elsewhere", async () => {
    const path = await addWorktree("T-1", { scope: "epic", id: "100" });
    sessions.handle("claude-code", { hook_event_name: "PostToolUse", session_id: "elsewhere", cwd: join(path, "src") });

    const result = await sweeper().sweep({ mission: { scope: "epic", id: "100" } }, caller);

    expect(result.removed).toEqual([]);
    expect(result.skipped[0]?.reason).toContain("working inside");
    expect(existsSync(path)).toBe(true);
  });

  it("removes a worktree once the session that worked in it has ended", async () => {
    const path = await addWorktree("T-1");
    sessions.handle("claude-code", { hook_event_name: "PostToolUse", session_id: "elsewhere", cwd: path });
    sessions.handle("claude-code", { hook_event_name: "SessionEnd", session_id: "elsewhere" });

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.removed).toHaveLength(1);
  });

  it("removes a worktree whose only occupant was a sub-agent that has stopped", async () => {
    const path = await addWorktree("T-1");
    sessions.handle("claude-code", { hook_event_name: "PostToolUse", session_id: "s", agent_id: "a1", cwd: path });
    sessions.handle("claude-code", { hook_event_name: "SubagentStop", session_id: "s", agent_id: "a1" });

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.removed).toHaveLength(1);
  });

  it("returns a worktree to its branch and deletes the park branch when the park commit fails", async () => {
    const path = await addWorktree("T-1");
    const hook = join(git(path, "rev-parse", "--git-path", "hooks"), "pre-commit");
    mkdirSync(join(hook, ".."), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\necho rejected >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    writeFileSync(join(path, "notes.txt"), "unverified");

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await sweeper().sweep({ ticket: "T-1" }, caller);

      expect(result.removed).toEqual([]);
      expect(result.parked).toEqual([]);
      expect(result.skipped).toHaveLength(1);
      expect(result.skipped[0]?.ticket).toBe("T-1");
      expect(git(path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("feat/T-1-thing");
      expect(git(main, "branch", "--list", "chore/*park*")).toBe("");
      expect(git(path, "status", "--porcelain")).toContain("notes.txt");
      expect(existsSync(path)).toBe(true);
      expect(registry.list()).toHaveLength(1);
    }
  });

  it("returns a detached worktree to detached HEAD when the park commit fails", async () => {
    const path = await addWorktree("T-1");
    git(path, "checkout", "-q", "--detach");
    const hook = join(git(path, "rev-parse", "--git-path", "hooks"), "pre-commit");
    mkdirSync(join(hook, ".."), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\nexit 1\n");
    chmodSync(hook, 0o755);
    writeFileSync(join(path, "notes.txt"), "unverified");

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.skipped).toHaveLength(1);
    expect(git(path, "rev-parse", "--abbrev-ref", "HEAD")).toBe("HEAD");
    expect(git(main, "branch", "--list", "chore/*park*")).toBe("");
  });

  it("never removes a worktree a session is working inside", async () => {
    const path = await addWorktree("T-1");

    const result = await sweeper([join(path)]).sweep({ ticket: "T-1" }, caller);

    expect(result.removed).toEqual([]);
    expect(result.skipped[0]?.reason).toContain("working inside");
    expect(existsSync(path)).toBe(true);
  });

  it("reports a worktree git refuses to remove as skipped and keeps it registered", async () => {
    const path = await addWorktree("T-1");
    git(main, "worktree", "lock", path);

    const result = await sweeper().sweep({ ticket: "T-1" }, caller);

    expect(result.removed).toEqual([]);
    expect(result.skipped).toHaveLength(1);
    expect(existsSync(path)).toBe(true);
    expect(registry.list()).toHaveLength(1);
  });

  it("prune forgets entries whose directory is gone", async () => {
    const path = await addWorktree("T-1");
    rmSync(path, { recursive: true, force: true });

    const result = await sweeper().prune(caller);

    expect(result.forgotten).toEqual([{ ticket: "T-1", path }]);
    expect(registry.list()).toEqual([]);
    expect(git(main, "worktree", "list", "--porcelain")).not.toContain(path);
  });

  it("prune sweeps worktrees whose mission lease is missing or expired and spares live ones and unowned ones", async () => {
    await addWorktree("T-1", { scope: "epic", id: "100" });
    await addWorktree("T-2", { scope: "epic", id: "200" });
    await addWorktree("T-3", { scope: "epic", id: "300" });
    await addWorktree("T-4");
    leases.acquire(main, { kind: "scope", scope: "epic", id: "200" }, other, 60_000);
    leases.acquire(main, { kind: "scope", scope: "epic", id: "300" }, other, 1);
    await new Promise((resolve) => setTimeout(resolve, 20));

    const result = await sweeper().prune(caller);

    expect(result.sweep.removed.map((entry) => entry.ticket).sort()).toEqual(["T-1", "T-3"]);
    expect(registry.list().map((record) => record.ticket).sort()).toEqual(["T-2", "T-4"]);
  });
});
