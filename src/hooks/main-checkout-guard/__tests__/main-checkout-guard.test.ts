import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MissionMarkerStore } from "../../mission-marker/mission-marker-store.js";
import { MainCheckoutGuard } from "../main-checkout-guard.js";

describe("MainCheckoutGuard", () => {
  let root: string;
  let main: string;
  let worktree: string;
  let env: Record<string, string>;
  const session = "sess-1";

  const payload = (command: string, cwd: string, extra: Record<string, unknown> = { agent_id: "agent-1" }): unknown => ({
    tool_name: "Bash",
    tool_input: { command },
    cwd,
    session_id: session,
    ...extra,
  });
  const guard = (): MainCheckoutGuard => new MainCheckoutGuard({ env });

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "fr-main-guard-")));
    main = join(root, "main");
    execFileSync("git", ["init", "-q", "-b", "main", main]);
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "root"], { cwd: main });
    mkdirSync(join(main, ".claude", "worktrees"), { recursive: true });
    worktree = join(main, ".claude", "worktrees", "t1");
    execFileSync("git", ["worktree", "add", "-q", "-b", "t1", worktree], { cwd: main });

    env = { XDG_STATE_HOME: join(root, "state"), FLIGHT_RULES_HOME: join(root, "state") };
    new MissionMarkerStore({ env }).write({
      v: 1,
      harness: "claude-code",
      sessionId: session,
      scope: "epic",
      id: "449",
      repositoryRoot: main,
      startedAt: "2026-12-10T00:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const mutating = [
    "git checkout x",
    "git switch x",
    "git commit -m x",
    "git merge x",
    "git rebase x",
    "git reset --hard",
    "git pull",
    "git push",
    "git stash",
    "git stash pop",
    "git cherry-pick abc",
    "git restore f",
    "git branch -m a b",
    "git branch -D a",
    "git branch --delete a",
    "flight-rules git commit --all",
    "flight-rules --repository x/y git commit --all",
    "flight-rules git checkout x",
    "flight-rules git merge x",
    "flight-rules git push",
    "flight-rules git raw --reason r -- reset",
    "git revert HEAD",
    "git am p.patch",
    "time -p git commit -m x",
    "env GIT_EDITOR=true git commit",
    "FOO=1 git checkout x",
  ];

  it.each(mutating)("denies `%s` from a subagent in the main checkout", (command) => {
    const out = guard().decide(payload(command, main));
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(JSON.stringify(out)).toContain(main);
    expect(JSON.stringify(out)).toContain("flight-rules worktree list");
  });

  it.each(mutating)("allows `%s` in a linked worktree nested under the main checkout", (command) => {
    expect(guard().decide(payload(command, worktree))).toBeUndefined();
  });

  it.each([
    "git status",
    "git log --oneline",
    "git diff",
    "git show HEAD",
    "git fetch origin",
    "git rev-parse HEAD",
    "git worktree list",
    "git branch",
    "git branch -r",
    "git stash list",
  ])("never denies read-only `%s`", (command) => {
    expect(guard().decide(payload(command, main))).toBeUndefined();
  });

  it("resolves sudo -p as taking a value", () => {
    expect(guard().decide(payload("sudo -p prompt git commit -m x", main))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
  });

  it("only guards the main checkout of the repository the mission runs in", () => {
    const other = join(root, "other");
    execFileSync("git", ["init", "-q", "-b", "main", other]);
    expect(guard().decide(payload("git commit -m x", other))).toBeUndefined();
    expect(guard().decide(payload(`git -C ${other} commit -m x`, main))).toBeUndefined();
    expect(guard().decide(payload("git commit -m x", main))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
  });

  it("guards every main checkout the marker records, and still allows an unrelated repository", () => {
    const second = join(root, "second");
    execFileSync("git", ["init", "-q", "-b", "main", second]);
    const unrelated = join(root, "unrelated");
    execFileSync("git", ["init", "-q", "-b", "main", unrelated]);
    new MissionMarkerStore({ env }).write({
      v: 1,
      harness: "claude-code",
      sessionId: session,
      scope: "epic",
      id: "449",
      repositoryRoot: main,
      repositories: [{ repository: "acme/second", mainCheckout: second }],
      startedAt: "2026-12-10T00:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });

    expect(guard().decide(payload("git commit -m x", second))).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(guard().decide(payload(`cd ${second} && git checkout x`, main))).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(guard().decide(payload("git commit -m x", unrelated))).toBeUndefined();
    expect(guard().decide(payload("git status", second))).toBeUndefined();
  });

  it("matches the marker root through a symlink", () => {
    const link = join(root, "link");
    symlinkSync(main, link);
    new MissionMarkerStore({ env }).write({
      v: 1,
      harness: "claude-code",
      sessionId: session,
      scope: "epic",
      id: "449",
      repositoryRoot: link,
      startedAt: "2026-12-10T00:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
    expect(guard().decide(payload("git commit -m x", main))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
  });

  it("follows cd between the main checkout and a worktree", () => {
    expect(guard().decide(payload(`cd ${main} && git checkout x`, worktree))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
    expect(guard().decide(payload(`cd ${worktree} && git commit -m x`, main))).toBeUndefined();
    expect(guard().decide(payload("cd .claude/worktrees/t1 && git commit -m x", main))).toBeUndefined();
    expect(guard().decide(payload(`cd ${worktree}; cd ${main}; git push`, worktree))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
  });

  it("honours git -C", () => {
    expect(guard().decide(payload(`git -C ${main} checkout x`, worktree))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
    expect(guard().decide(payload(`git -C ${worktree} commit -m x`, main))).toBeUndefined();
  });

  it("allows a command whose directory cannot be resolved", () => {
    expect(guard().decide(payload("cd $UNKNOWN && git checkout x", main))).toBeUndefined();
    expect(guard().decide(payload("git checkout x", undefined as unknown as string))).toBeUndefined();
  });

  it("allows a directory outside any repository", () => {
    expect(guard().decide(payload("git checkout x", root))).toBeUndefined();
  });

  it("does not guard the orchestrator, a session without a marker, or a payload with no session", () => {
    expect(guard().decide(payload("git checkout x", main, {}))).toBeUndefined();
    expect(guard().decide(payload("git checkout x", main, { agent_id: "a", session_id: "other" }))).toBeUndefined();
    expect(guard().decide(payload("git checkout x", main, { agent_id: "a", session_id: undefined }))).toBeUndefined();
  });

  it("allows the command when anything fails", () => {
    const broken = new MainCheckoutGuard({
      env,
      markers: {
        read: () => {
          throw new Error("boom");
        },
      },
    });
    expect(broken.decide(payload("git checkout x", main))).toBeUndefined();
    expect(guard().decide("not a payload")).toBeUndefined();
  });
});
