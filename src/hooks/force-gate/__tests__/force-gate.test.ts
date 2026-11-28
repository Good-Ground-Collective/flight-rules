import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GitDirForceGrantStore } from "../../../git/force-grant/git-dir-force-grant-store.js";
import { ForceGate } from "../force-gate.js";

describe("ForceGate", () => {
  let repo: string;
  const gate = new ForceGate({ env: {} });
  const bash = (command: string): unknown => ({ tool_name: "Bash", tool_input: { command }, cwd: repo });
  const decision = (command: string): string | undefined =>
    gate.decide(bash(command))?.hookSpecificOutput.permissionDecision;

  beforeEach(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), "force-gate-")));
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(repo, { recursive: true, force: true });
  });

  it("asks for a forced push and a forced amend when no grant exists", () => {
    expect(decision("flight-rules git push --force")).toBe("ask");
    expect(decision("flight-rules git commit --amend --force")).toBe("ask");
    expect(decision("FOO=1 /usr/local/bin/flight-rules git push --remote origin --force && echo done")).toBe("ask");
  });

  it("names the force and how to grant in the reason", () => {
    const reason = gate.decide(bash("flight-rules git push --force"))?.hookSpecificOutput.permissionDecisionReason;
    expect(reason).toContain("--force");
    expect(reason).toContain("! flight-rules git force-grant --hours");
  });

  it("lets forced calls through the gate while a grant is live", () => {
    new GitDirForceGrantStore({ cwd: repo }).grant(2);

    expect(decision("flight-rules git push --force")).toBeUndefined();
    expect(decision("flight-rules git commit --amend --force")).toBeUndefined();
  });

  it("asks again once the grant has expired", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    new GitDirForceGrantStore({ cwd: repo }).grant(1);
    vi.setSystemTime(new Date("2026-01-01T02:00:00Z"));

    expect(decision("flight-rules git push --force")).toBe("ask");
  });

  it("denies force-grant with or without --revoke even under a live grant", () => {
    new GitDirForceGrantStore({ cwd: repo }).grant(2);

    expect(decision("flight-rules git force-grant --hours 4")).toBe("deny");
    expect(decision("flight-rules git force-grant --revoke")).toBe("deny");
    expect(decision("cd x && flight-rules git force-grant")).toBe("deny");
    const reason = gate.decide(bash("flight-rules git force-grant"))?.hookSpecificOutput.permissionDecisionReason;
    expect(reason).toContain("! ");
  });

  it("ignores calls that do not force", () => {
    expect(decision("flight-rules git push")).toBeUndefined();
    expect(decision("flight-rules git commit --force")).toBeUndefined();
    expect(decision("flight-rules git commit --amend")).toBeUndefined();
    expect(decision("git push --force")).toBeUndefined();
    expect(decision('echo "flight-rules git push --force"')).toBeUndefined();
    expect(gate.decide({ tool_name: "Edit" })).toBeUndefined();
  });

  it("falls back to the project directory from the environment", () => {
    new GitDirForceGrantStore({ cwd: repo }).grant(2);
    const scoped = new ForceGate({ env: { CLAUDE_PROJECT_DIR: repo } });
    const payload = { tool_name: "Bash", tool_input: { command: "flight-rules git push --force" }, cwd: tmpdir() };

    expect(scoped.decide(payload)).toBeUndefined();
  });
});
