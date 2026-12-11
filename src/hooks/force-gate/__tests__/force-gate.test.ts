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
    vi.unstubAllEnvs();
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

  it.each([
    "env flight-rules git push --force",
    "env A=b flight-rules git push --force",
    "env -u X A=b flight-rules git push --force",
    "command flight-rules git push --force",
    "exec flight-rules git push --force",
    "sudo flight-rules git push --force",
    "sudo -u root flight-rules git push --force",
    "time flight-rules git push --force",
    "nice -n 5 flight-rules git push --force",
    "xargs flight-rules git push --force",
    "npx flight-rules git push --force",
    "npx -y flight-rules git push --force",
    "npx -y @good-ground-collective/flight-rules git push --force",
    "npx @good-ground-collective/flight-rules@1.2.3 git push --force",
    "npx flight-rules@latest git push --force",
    'bash -c "flight-rules git push --force"',
    "sh -c 'flight-rules git push --force'",
    "zsh -c 'cd x && flight-rules git push --force'",
    "bash -lc 'flight-rules git push --force'",
    'eval "flight-rules git push --force"',
    "eval flight-rules git push --force",
    "bash -c \"sh -c 'flight-rules git push --force'\"",
    "node /x/bin/flight-rules.mjs git push --force",
    "node ./flight-rules.js git push --force",
    "flight-rules --tracker linear git push --force",
    "flight-rules --repository x/y git push --force",
    "flight-rules --repository x/y git commit --amend --force",
    "flight-rules --verbose git push --force",
    "env FOO=1 npx -y flight-rules --x git commit --amend --force",
  ])("asks for a forced call through a wrapper: %s", (command) => {
    expect(decision(command)).toBe("ask");
  });

  it.each([
    "env flight-rules git force-grant",
    "env A=b flight-rules git force-grant --revoke",
    "command flight-rules git force-grant",
    "exec flight-rules git force-grant",
    "sudo flight-rules git force-grant --hours 4",
    "time flight-rules git force-grant",
    "nice flight-rules git force-grant",
    "xargs flight-rules git force-grant",
    "npx flight-rules git force-grant",
    "npx -y flight-rules git force-grant --revoke",
    "npx @good-ground-collective/flight-rules@1.0.0 git force-grant",
    'bash -c "flight-rules git force-grant"',
    "sh -c 'flight-rules git force-grant --revoke'",
    "zsh -c 'flight-rules git force-grant'",
    'eval "flight-rules git force-grant --revoke"',
    "node /x/bin/flight-rules.mjs git force-grant",
    "flight-rules --some-global git force-grant",
  ])("denies force-grant through a wrapper even under a live grant: %s", (command) => {
    new GitDirForceGrantStore({ cwd: repo }).grant(2);

    expect(decision(command)).toBe("deny");
  });

  it("ignores wrapped calls that do not force and plain mentions", () => {
    expect(decision("env flight-rules git push")).toBeUndefined();
    expect(decision('bash -c "flight-rules git commit --amend"')).toBeUndefined();
    expect(decision("npx flight-rules git push")).toBeUndefined();
    expect(decision("npx other-tool git push --force")).toBeUndefined();
    expect(decision("node script.js git push --force")).toBeUndefined();
    expect(decision("env git push --force")).toBeUndefined();
    expect(decision('echo "env flight-rules git push --force"')).toBeUndefined();
    expect(decision("echo flight-rules git push --force")).toBeUndefined();
    expect(decision("bash script.sh flight-rules git push --force")).toBeUndefined();
    expect(decision("toString flight-rules git push --force")).toBeUndefined();
  });

  it("stops unwrapping past a small nesting depth", () => {
    expect(decision("bash -c \"bash -c \\\"bash -c 'bash -c \\\\\\\"bash -c flight-rules\\\\\\\"'\\\"\"")).toBeUndefined();
  });

  it("ignores calls that do not force", () => {
    expect(decision("flight-rules git push")).toBeUndefined();
    expect(decision("flight-rules git commit --force")).toBeUndefined();
    expect(decision("flight-rules git commit --amend")).toBeUndefined();
    expect(decision("git push --force")).toBeUndefined();
    expect(decision('echo "flight-rules git push --force"')).toBeUndefined();
    expect(gate.decide({ tool_name: "Edit" })).toBeUndefined();
  });

  it("falls back to the project directory when the payload has no cwd", () => {
    new GitDirForceGrantStore({ cwd: repo }).grant(2);
    const scoped = new ForceGate({ env: { CLAUDE_PROJECT_DIR: repo } });
    const payload = { tool_name: "Bash", tool_input: { command: "flight-rules git push --force" } };

    expect(scoped.decide(payload)).toBeUndefined();
  });

  it("honours a live grant in the repository the command runs in when the project dir is elsewhere", () => {
    const elsewhere = realpathSync(mkdtempSync(join(tmpdir(), "force-gate-other-")));
    execFileSync("git", ["init", "-q", "-b", "main", elsewhere]);
    new GitDirForceGrantStore({ cwd: repo }).grant(2);
    const scoped = new ForceGate({ env: { CLAUDE_PROJECT_DIR: elsewhere } });

    expect(scoped.decide(bash("flight-rules git push --force"))).toBeUndefined();
    rmSync(elsewhere, { recursive: true, force: true });
  });

  it("does not let a grant in the project dir cover a different repository", () => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), "force-gate-project-")));
    execFileSync("git", ["init", "-q", "-b", "main", project]);
    new GitDirForceGrantStore({ cwd: project }).grant(2);
    const scoped = new ForceGate({ env: { CLAUDE_PROJECT_DIR: project } });

    expect(scoped.decide(bash("flight-rules git push --force"))?.hookSpecificOutput.permissionDecision).toBe("ask");
    rmSync(project, { recursive: true, force: true });
  });

  it("falls back to the process environment when no env is given", () => {
    new GitDirForceGrantStore({ cwd: repo }).grant(2);
    vi.stubEnv("CLAUDE_PROJECT_DIR", repo);
    const scoped = new ForceGate();
    const payload = { tool_name: "Bash", tool_input: { command: "flight-rules git push --force" } };

    expect(scoped.decide(payload)).toBeUndefined();
  });
});
