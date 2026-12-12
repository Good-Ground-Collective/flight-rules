import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CommitGuard } from "../commit-guard.js";

const configured = new CommitGuard({ isConfigured: () => true, env: {} });
const bash = (command: string, cwd = "/repo"): unknown => ({
  hook_event_name: "PreToolUse",
  tool_name: "Bash",
  tool_input: { command },
  cwd,
});

describe("CommitGuard.commitsWithMessage", () => {
  it.each([
    'git commit -m "feat: x"',
    "git commit -F msg.txt",
    "git commit",
    "git -C sub commit -m x",
    "git -c user.name=bot commit -m x",
    "/usr/bin/git commit -m x",
    "GIT_AUTHOR_NAME=bot git commit -m x",
    "git add a.ts && git commit -m x",
    "npm test; git commit -am x",
    "(cd sub && git commit -m x)",
    'git commit --amend -m "new message"',
  ])("flags %s", (command) => {
    expect(configured.commitsWithMessage(command)).toBe(true);
  });

  it.each([
    "flight-rules git commit --type feat --scope x --description y",
    "flight-rules git raw --reason r -- commit -m x",
    "git status",
    "git log --grep commit",
    'echo "git commit -m x is blocked"',
    "git commit --no-edit",
    "git commit --amend --no-edit",
    "git merge --no-edit origin/main",
    "FLIGHT_RULES_RAW_GIT=1 git commit -m x",
    "export FLIGHT_RULES_RAW_GIT=1; git commit -m x",
    "gh pr create --title 'git commit fix'",
  ])("allows %s", (command) => {
    expect(configured.commitsWithMessage(command)).toBe(false);
  });
});

describe("CommitGuard directory resolution", () => {
  const inRepo = (dir: string): boolean => dir.startsWith("/flight");
  const guard = new CommitGuard({ isConfigured: inRepo, env: { CLAUDE_PROJECT_DIR: "/plain" } });

  it("judges a commit by the directory it cd's into", () => {
    expect(guard.decide(bash("cd /flight/other && git commit -m x", "/plain"))).toBeDefined();
    expect(guard.decide(bash("cd /elsewhere && git commit -m x", "/flight/a"))).toBeUndefined();
  });

  it("judges a commit by git -C", () => {
    expect(guard.decide(bash("git -C /flight/other commit -m x", "/plain"))).toBeDefined();
    expect(guard.decide(bash("git -C /elsewhere commit -m x", "/flight/a"))).toBeUndefined();
  });

  it("falls back to the project directory when the command does not move", () => {
    expect(guard.decide(bash("git commit -m x", "/plain"))).toBeUndefined();
    const flightProject = new CommitGuard({ isConfigured: inRepo, env: { CLAUDE_PROJECT_DIR: "/flight/p" } });
    expect(flightProject.decide(bash("git commit -m x", "/plain"))).toBeDefined();
  });
});

describe("CommitGuard.decide", () => {
  it("denies with a reason naming the CLI verbs and git raw", () => {
    const decision = configured.decide(bash('git commit -m "fix: x"'));
    expect(decision?.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(decision?.hookSpecificOutput.hookEventName).toBe("PreToolUse");
    expect(decision?.hookSpecificOutput.permissionDecisionReason).toContain("flight-rules git commit");
    const reason = decision?.hookSpecificOutput.permissionDecisionReason ?? "";
    expect(reason).toContain("flight-rules git commit --all");
    expect(reason).toContain("flight-rules git commit --amend");
    expect(reason).toContain("flight-rules git merge <ref>");
    expect(reason).toContain("flight-rules git raw --reason");
    expect(reason).toContain("git commit --cleanup=whitespace -F <absolute printed path>");
    expect(reason).toContain("Only `git commit` calls that write a message are guarded");
    expect(reason).not.toContain("FLIGHT_RULES_RAW_GIT");
  });

  it("allows commits in a repo without flight-rules config", () => {
    const guard = new CommitGuard({ isConfigured: () => false, env: {} });
    expect(guard.decide(bash("git commit -m x"))).toBeUndefined();
  });

  it("allows when reading config throws", () => {
    const guard = new CommitGuard({
      isConfigured: () => {
        throw new Error("bad json");
      },
      env: {},
    });
    expect(guard.decide(bash("git commit -m x"))).toBeUndefined();
  });

  it("checks CLAUDE_PROJECT_DIR in preference to the payload cwd", () => {
    const seen: string[] = [];
    const guard = new CommitGuard({
      isConfigured: (dir) => {
        seen.push(dir);
        return true;
      },
      env: { CLAUDE_PROJECT_DIR: "/project" },
    });
    guard.decide(bash("git commit -m x", "/project/sub"));
    expect(seen).toEqual(["/project"]);
  });

  it("ignores other tools and malformed payloads", () => {
    expect(configured.decide({ tool_name: "Edit", tool_input: { command: "git commit -m x" } })).toBeUndefined();
    expect(configured.decide({ tool_name: "Bash" })).toBeUndefined();
    expect(configured.decide("not an object")).toBeUndefined();
    expect(configured.decide({ tool_name: "Bash", tool_input: { command: 42 } })).toBeUndefined();
  });
});

describe("CommitGuard with the real config store", () => {
  let root: string | undefined;

  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  });

  const setup = (withConfig: boolean): CommitGuard => {
    root = mkdtempSync(join(tmpdir(), "fr-commit-guard-"));
    const project = join(root, "project");
    mkdirSync(join(project, ".claude"), { recursive: true });
    mkdirSync(join(root, "user"));
    if (withConfig) {
      writeFileSync(
        join(project, ".claude", "settings.json"),
        JSON.stringify({ pluginConfigs: { "flight-rules@flight-rules": { options: { tracker: "github" } } } }),
      );
    }
    return new CommitGuard({ env: { CLAUDE_PROJECT_DIR: project, CLAUDE_CONFIG_DIR: join(root, "user") } });
  };

  it("denies when project settings hold flight-rules config", () => {
    expect(setup(true).decide(bash("git commit -m x"))).toBeDefined();
  });

  it("allows when no layer holds flight-rules config", () => {
    expect(setup(false).decide(bash("git commit -m x"))).toBeUndefined();
  });

  it("allows when only user settings hold flight-rules config", () => {
    const guard = setup(false);
    if (root === undefined) throw new Error("setup did not run");
    writeFileSync(
      join(root, "user", "settings.json"),
      JSON.stringify({ pluginConfigs: { "flight-rules@flight-rules": { options: { tracker: "jira" } } } }),
    );
    expect(guard.decide(bash("git commit -m x"))).toBeUndefined();
  });
});

describe("CommitGuard message file resolution", () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  });

  const setup = (): { dir: string; guard: CommitGuard } => {
    dir = mkdtempSync(join(tmpdir(), "fr-commit-guard-files-"));
    mkdirSync(join(dir, "sub", "deeper"), { recursive: true });
    mkdirSync(join(dir, "a b"));
    for (const file of ["m.txt", "sub/m.txt", "sub/deeper/m.txt", "a b/m.txt"]) {
      writeFileSync(join(dir, file), "feat: x\n\nFlight-Rules-Version: x\n");
    }
    writeFileSync(join(dir, "hand.txt"), "feat: written by hand\n");
    return { dir, guard: new CommitGuard({ isConfigured: () => true, env: { TMP: dir } }) };
  };

  it("expands a same-command assignment joined with ; or &&", () => {
    const { dir, guard } = setup();
    expect(guard.commitsWithMessage(`S=${dir}; git commit -F $S/m.txt`)).toBe(false);
    expect(guard.commitsWithMessage(`S=${dir} && git commit -F "\${S}/m.txt"`)).toBe(false);
    expect(guard.commitsWithMessage(`export S=${dir}; git commit -F "$S/m.txt"`)).toBe(false);
  });

  it("expands a variable from the injected environment", () => {
    const { guard } = setup();
    expect(guard.commitsWithMessage('git commit -F "$TMP/m.txt"', "/elsewhere")).toBe(false);
  });

  it("resolves relative paths against cumulative -C directories", () => {
    const { dir, guard } = setup();
    expect(guard.commitsWithMessage("git -C sub commit -F m.txt", dir)).toBe(false);
    expect(guard.commitsWithMessage("git -C sub -C deeper commit -F m.txt", dir)).toBe(false);
    expect(guard.commitsWithMessage(`git -C /nowhere -C ${dir} commit -F m.txt`, "/elsewhere")).toBe(false);
    expect(guard.commitsWithMessage("git -C sub commit -F hand.txt", dir)).toBe(true);
    expect(guard.commitsWithMessage("git -C missing commit -F m.txt", dir)).toBe(true);
  });

  it("reads a quoted path containing spaces as one path", () => {
    const { dir, guard } = setup();
    expect(guard.commitsWithMessage(`git commit -F "${dir}/a b/m.txt"`)).toBe(false);
    expect(guard.commitsWithMessage(`git commit -F '${dir}/a b/m.txt'`)).toBe(false);
  });

  it("blocks a path it cannot resolve statically", () => {
    const { dir, guard } = setup();
    expect(guard.commitsWithMessage("git commit -F $NOPE/m.txt", dir)).toBe(true);
    expect(guard.commitsWithMessage('git commit -F "$(mktemp)"', dir)).toBe(true);
    expect(guard.commitsWithMessage("git commit -F $(mktemp)", dir)).toBe(true);
    expect(guard.commitsWithMessage("git commit -F `mktemp`", dir)).toBe(true);
    expect(guard.commitsWithMessage("git commit -F -", dir)).toBe(true);
    expect(guard.commitsWithMessage("git commit -F m.txt")).toBe(true);
  });

  it("does not apply a prefix assignment on the git command itself", () => {
    const { dir, guard } = setup();
    expect(guard.commitsWithMessage(`S=${dir} git commit -F $S/m.txt`)).toBe(true);
  });

  it("still blocks a hand-written message file", () => {
    const { dir, guard } = setup();
    expect(guard.commitsWithMessage(`git commit -F ${dir}/hand.txt`)).toBe(true);
  });

  it("ignores heredoc bodies that mention commits", () => {
    const { guard } = setup();
    const writeDoc = "cat > f.md <<'EOF'\n# Notes\ngit commit -F msg.txt\ngit commit -qam fix\nEOF\n";
    expect(guard.commitsWithMessage(writeDoc)).toBe(false);
    expect(guard.commitsWithMessage("python3 - <<'PY'\nprint('git commit -m x')\ngit commit -qam y\nPY")).toBe(false);
    expect(guard.commitsWithMessage("cat <<EOF\ngit commit -m x\nEOF")).toBe(false);
    expect(guard.commitsWithMessage('cat <<"EOF"\ngit commit -m x\nEOF')).toBe(false);
    expect(guard.commitsWithMessage("cat <<-EOF\n\tgit commit -m x\n\tEOF")).toBe(false);
  });

  it("flags a commit after the heredoc terminator", () => {
    const { guard } = setup();
    expect(guard.commitsWithMessage("cat > f.md <<'EOF'\nnotes\nEOF\ngit commit -m x")).toBe(true);
    expect(guard.commitsWithMessage("cat > f.md <<'EOF' && git commit -m x\nnotes\nEOF")).toBe(true);
  });

  it("does not treat text inside quotes as a command", () => {
    const { guard } = setup();
    expect(guard.commitsWithMessage("echo 'git commit -m x'; echo \"a && git commit -m y\"")).toBe(false);
  });
});
