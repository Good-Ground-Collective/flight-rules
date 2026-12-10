import { describe, expect, it } from "vitest";
import { CommitGuard } from "../../commit-guard/commit-guard.js";
import { ForceGate } from "../../force-gate/force-gate.js";
import { MainCheckoutGuard } from "../../main-checkout-guard/main-checkout-guard.js";
import { PreBashHook } from "../pre-bash.js";

const bash = (command: string): unknown => ({ tool_name: "Bash", tool_input: { command, timeout: 1000 }, cwd: "/repo" });
const trailer = "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>";

describe("PreBashHook", () => {
  it("denies a raw commit in a flight-rules repo before stripping anything", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => true, env: {} }) });
    const out = hook.handle(bash(`git commit -m "fix: x\n\n${trailer}"`));
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
  });

  it("strips attribution from a commit outside a flight-rules repo and keeps other input fields", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => false, env: {} }) });
    expect(hook.handle(bash(`git commit -m "fix: x\n\n${trailer}"`))).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        updatedInput: { command: 'git commit -m "fix: x"', timeout: 1000 },
      },
    });
  });

  it("strips attribution from a bypassed commit in a flight-rules repo", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => true, env: {} }) });
    const out = hook.handle(bash(`FLIGHT_RULES_RAW_GIT=1 git commit -m "fix: x\n\n${trailer}"`));
    expect(out).toMatchObject({ hookSpecificOutput: { updatedInput: { command: 'FLIGHT_RULES_RAW_GIT=1 git commit -m "fix: x"' } } });
  });

  it("strips attribution from a raw git commit whose reason holds shell operators", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => true, env: {} }) });
    const out = hook.handle(bash(`flight-rules git raw --reason "a; b | c" -- commit -m "fix: x\n\n${trailer}"`));
    expect(out).toMatchObject({
      hookSpecificOutput: { updatedInput: { command: 'flight-rules git raw --reason "a; b | c" -- commit -m "fix: x"' } },
    });
  });

  it("strips attribution from a merge message", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => true, env: {} }) });
    const out = hook.handle(bash(`git merge -m "merge: x\n\n${trailer}" topic`));
    expect(out).toMatchObject({ hookSpecificOutput: { updatedInput: { command: 'git merge -m "merge: x" topic' } } });
  });

  it("denies a raw commit before the force gate is consulted", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => true, env: {} }), forceGate: new ForceGate({ env: {} }) });
    const out = hook.handle(bash(`git commit -m "x" && flight-rules git push --force`));
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(JSON.stringify(out)).toContain("flight-rules git commit");
  });

  it("denies force-grant ahead of attribution stripping", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => false, env: {} }), forceGate: new ForceGate({ env: {} }) });
    const out = hook.handle(bash(`git commit -m "fix: x\n\n${trailer}" && flight-rules git force-grant --hours 4`));
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
    expect(JSON.stringify(out)).not.toContain("updatedInput");
  });

  it("asks for a forced push without rewriting anything", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => false, env: {} }), forceGate: new ForceGate({ env: {} }) });
    const out = hook.handle(bash("flight-rules git push --force"));
    expect(out).toMatchObject({ hookSpecificOutput: { permissionDecision: "ask" } });
    expect(JSON.stringify(out)).not.toContain("updatedInput");
  });

  it("returns both the ask and the rewrite when a forced command also needs stripping", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => false, env: {} }), forceGate: new ForceGate({ env: {} }) });
    const out = hook.handle(bash(`git commit -m "fix: x\n\n${trailer}" && flight-rules git push --force`));
    expect(out).toMatchObject({
      hookSpecificOutput: {
        permissionDecision: "ask",
        updatedInput: { command: 'git commit -m "fix: x" && flight-rules git push --force' },
      },
    });
  });

  it("returns nothing for commands with nothing to change", () => {
    const hook = new PreBashHook({ guard: new CommitGuard({ isConfigured: () => false, env: {} }) });
    expect(hook.handle(bash("git status"))).toBeUndefined();
    expect(hook.handle(bash('git commit -m "fix: x"'))).toBeUndefined();
    expect(hook.handle({ tool_name: "Edit" })).toBeUndefined();
  });

  it("lets the main checkout guard's deny win over the commit guard and attribution stripping", () => {
    const mainCheckoutGuard = new MainCheckoutGuard({
      env: {},
      markers: {
        read: () => ({
          v: 1,
          harness: "claude-code",
          sessionId: "s",
          scope: "epic",
          id: "1",
          repositoryRoot: "/repo",
          startedAt: "2026-12-10T00:00:00Z",
          consecutiveBlocks: 0,
          lastFingerprint: null,
        }),
      },
      detector: { mainCheckoutOf: () => "/repo" },
    });
    const hook = new PreBashHook({ mainCheckoutGuard, guard: new CommitGuard({ isConfigured: () => true, env: {} }) });
    const out = hook.handle({ ...(bash(`git commit -m "fix: x\n\n${trailer}"`) as object), session_id: "s", agent_id: "a" });
    expect(JSON.stringify(out)).toContain("main checkout");
    expect(JSON.stringify(out)).not.toContain("flight-rules git commit --type");
  });
});
