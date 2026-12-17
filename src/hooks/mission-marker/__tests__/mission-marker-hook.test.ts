import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHookCommand } from "../../commands/hook/command.js";
import { MainCheckoutGuard } from "../../main-checkout-guard/main-checkout-guard.js";
import { MissionMarkerHook } from "../mission-marker-hook.js";
import { MissionMarkerStore } from "../mission-marker-store.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { MissionRunError } from "../../../tasks/mission-run/mission-run-error.js";
import { FlightRulesHome } from "../../../shared/flight-rules-home/flight-rules-home.js";
import { RepositoryLeaseStore } from "../../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../../git/repository-lease/session-lease-holders.js";

const tracker = "github:acme/widgets";

const directories: string[] = [];
const temporary = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-mission-hook-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  vi.useRealTimers();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const setup = () => {
  const state = temporary();
  const repository = temporary();
  execFileSync("git", ["init", "--quiet"], { cwd: repository });
  const store = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
  const runs = new MissionRunStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
  const leases = new RepositoryLeaseStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: state } }) });
  const trackerIdentity = vi.fn<(launchDir: string) => string | undefined>(() => tracker);
  return { store, runs, leases, trackerIdentity, hook: new MissionMarkerHook({ store, runs, leases, trackerIdentity }), repository, state };
};

const payload = (cwd: string, command: string, extra: Record<string, unknown> = {}) => ({
  hook_event_name: "PostToolUse",
  session_id: "session-1",
  cwd,
  tool_name: "Bash",
  tool_input: { command },
  tool_response: { stdout: "", stderr: "", interrupted: false },
  ...extra,
});

describe("MissionMarkerHook", () => {
  it("carries the run's recorded repositories onto a restarted marker and keeps guarding them", () => {
    const { store, runs, hook, repository, state } = setup();
    const second = temporary();
    execFileSync("git", ["init", "--quiet", "-b", "main"], { cwd: second });
    const repositories = [
      { repository: "acme/first", mainCheckout: repository },
      { repository: "acme/second", mainCheckout: second },
    ];
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "352", goAhead: { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null }, settled: [], repositories });

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    expect(store.read("claude-code", "session-1")?.repositories).toEqual(repositories);
    const guard = new MainCheckoutGuard({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    expect(
      guard.decide({ tool_name: "Bash", tool_input: { command: "git commit -m x" }, cwd: second, session_id: "session-1", agent_id: "agent-1" }),
    ).toMatchObject({ hookSpecificOutput: { permissionDecision: "deny" } });
  });

  it("carries the existing marker's repositories when the run records none, and writes none when nothing is recorded", () => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    expect(store.read("claude-code", "session-1")).not.toHaveProperty("repositories");

    const existing = store.read("claude-code", "session-1");
    if (existing === undefined) throw new Error("marker missing");
    const repositories = [{ repository: "acme/second", mainCheckout: "/somewhere/second" }];
    store.write({ ...existing, repositories });
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    expect(store.read("claude-code", "session-1")?.repositories).toEqual(repositories);
  });

  it("gives a resumed mission a marker whose repositories match the stored run's", () => {
    const { store, runs, hook, repository } = setup();
    const repositories = [{ repository: "acme/second", mainCheckout: "/somewhere/second" }];
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "352", goAhead: { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null }, settled: [], repositories });

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352 --resume"));

    expect(store.read("claude-code", "session-1")?.repositories).toEqual(repositories);
  });

  it("merges the run's repositories with the existing marker's for the same mission, run entries first", () => {
    const { store, runs, hook, repository } = setup();
    const b = { repository: "acme/b", mainCheckout: "/somewhere/b" };
    const c = { repository: "acme/c", mainCheckout: "/somewhere/c" };
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "352", goAhead: { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null }, settled: [], repositories: [b] });
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    const existing = store.read("claude-code", "session-1");
    if (existing === undefined) throw new Error("marker missing");
    store.write({ ...existing, repositories: [c, b] });

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    expect(store.read("claude-code", "session-1")?.repositories).toEqual([b, c]);
  });

  it("still writes the marker when the stored run cannot be read unambiguously", () => {
    const { store, runs, leases, trackerIdentity, repository } = setup();
    vi.spyOn(runs, "read").mockImplementation(() => {
      throw new MissionRunError("ambiguous");
    });
    const hook = new MissionMarkerHook({ store, runs, leases, trackerIdentity });

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    expect(store.read("claude-code", "session-1")).toMatchObject({ sessionId: "session-1", scope: "epic", id: "352" });
  });

  it("records the main checkout as the marker's repository root when the payload cwd is a linked worktree", () => {
    const { store, hook, repository } = setup();
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "root"], { cwd: repository });
    const worktree = join(temporary(), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", worktree], { cwd: repository });

    hook.handle("claude-code", payload(worktree, "flight-rules mission start epic 352"));

    expect(store.read("claude-code", "session-1")?.repositoryRoot).toBe(repository);
  });

  it("writes the marker when a mission start succeeded, keyed by the session", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T14:00:00.123Z"));
    const { store, hook, repository } = setup();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    expect(store.read("claude-code", "session-1")).toEqual({
      v: 1,
      harness: "claude-code",
      sessionId: "session-1",
      scope: "epic",
      id: "352",
      repositoryRoot: repository,
      launchDir: repository,
      trackerIdentity: tracker,
      startedAt: "2026-12-06T14:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
  });

  it("records the git top level when the command ran in a subdirectory", () => {
    const { store, hook, repository } = setup();
    execFileSync("mkdir", ["-p", join(repository, "pkg", "deep")]);

    hook.handle("codex", payload(join(repository, "pkg", "deep"), "flight-rules mission start initiative 4"));

    expect(store.read("codex", "session-1")).toMatchObject({ harness: "codex", scope: "initiative", id: "4", repositoryRoot: repository });
  });

  it("removes the marker when a mission stop succeeded", () => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    hook.handle("claude-code", payload(repository, "flight-rules mission stop"));

    expect(store.read("claude-code", "session-1")).toBeUndefined();
  });

  it.each([
    ["flight-rules mission stop --session session-1"],
    ["flight-rules mission stop --session=session-1"],
    ["flight-rules mission stop epic 352 --session session-1"],
    ["flight-rules mission stop epic 352 --session=session-1"],
  ])("removes the named session's marker on %s", (command) => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    hook.handle("claude-code", payload(repository, command, { session_id: "terminal" }));

    expect(store.read("claude-code", "session-1")).toBeUndefined();
  });

  it("keeps a session's marker when the stop names another session or another mission", () => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    hook.handle("claude-code", payload(repository, "flight-rules mission stop --session session-2"));
    hook.handle("claude-code", payload(repository, "flight-rules mission stop epic 352 --session session-2"));
    hook.handle("claude-code", payload(repository, "flight-rules mission stop initiative 11 --session session-1"));
    hook.handle("claude-code", payload(repository, "flight-rules mission stop epic 353 --session=session-1"));

    expect(store.read("claude-code", "session-1")).toMatchObject({ scope: "epic", id: "352" });
  });

  it("removes only the named session's marker, not the calling session's", () => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352", { session_id: "session-2" }));

    hook.handle("claude-code", payload(repository, "flight-rules mission stop --session session-2"));

    expect(store.read("claude-code", "session-1")).toBeDefined();
    expect(store.read("claude-code", "session-2")).toBeUndefined();
  });

  it("removes the run stored for the marker's checkout and scope on stop, and no other run", () => {
    const { store, runs, hook, repository } = setup();
    const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null };
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "352", goAhead, settled: [] });
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "400", goAhead, settled: [] });
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352 --resume"));
    expect(store.read("claude-code", "session-1")).toMatchObject({ scope: "epic", id: "352" });

    hook.handle("claude-code", payload(repository, "flight-rules mission stop"));

    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeUndefined();
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "400" })).toBeDefined();
  });

  it("releases the scope lease the session holds on stop, and not one another session holds", () => {
    const { hook, repository, leases } = setup();
    const holders = new SessionLeaseHolders();
    const key = { kind: "scope", trackerIdentity: tracker, scope: "epic", id: "352" } as const;
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    leases.acquire(repository, key, holders.forSession("claude-code", "session-1"), 60_000);

    hook.handle("claude-code", payload(repository, "flight-rules mission stop"));
    expect(leases.read(repository, key)).toBeUndefined();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    leases.acquire(repository, key, holders.forSession("codex", "other"), 60_000);
    hook.handle("claude-code", payload(repository, "flight-rules mission stop"));
    expect(leases.read(repository, key)?.holder.sessionId).toBe("other");
  });

  it("releases the scope lease of the session named by --session, run from another session, and not one another session holds", () => {
    const { hook, repository, leases } = setup();
    const holders = new SessionLeaseHolders();
    const key = { kind: "scope", trackerIdentity: tracker, scope: "epic", id: "352" } as const;
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    leases.acquire(repository, key, holders.forSession("claude-code", "session-1"), 60_000);

    hook.handle("claude-code", payload(repository, "flight-rules mission stop --session session-1", { session_id: "terminal" }));
    expect(leases.read(repository, key)).toBeUndefined();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    leases.acquire(repository, key, holders.forSession("claude-code", "session-2"), 60_000);
    hook.handle("claude-code", payload(repository, "flight-rules mission stop --session session-1", { session_id: "terminal" }));
    expect(leases.read(repository, key)?.holder.sessionId).toBe("session-2");
  });

  it("keeps the session's marker and run when a stop names another scope or runs against another tracker, and clears them when it names this one", () => {
    const { store, runs, hook, repository, trackerIdentity } = setup();
    const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null };
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "352", goAhead, settled: [] });
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352 --resume"));

    hook.handle("claude-code", payload(repository, "flight-rules mission stop initiative 11"));
    expect(store.read("claude-code", "session-1")).toMatchObject({ scope: "epic", id: "352" });
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeDefined();

    const elsewhere = temporary();
    trackerIdentity.mockImplementation((launchDir) => (launchDir === elsewhere ? "github:acme/other" : tracker));
    hook.handle("claude-code", payload(elsewhere, "flight-rules mission stop epic 352"));
    expect(store.read("claude-code", "session-1")).toMatchObject({ scope: "epic", id: "352" });
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeDefined();

    hook.handle("claude-code", payload(repository, "flight-rules mission stop epic 352"));
    expect(store.read("claude-code", "session-1")).toBeUndefined();
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeUndefined();
  });

  it("keeps a pre-upgrade marker and its run when a targeted stop runs against another tracker", () => {
    const { store, runs, hook, repository, trackerIdentity } = setup();
    const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null };
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "352", goAhead, settled: [] });
    store.write({
      v: 1,
      harness: "claude-code",
      sessionId: "session-1",
      scope: "epic",
      id: "352",
      repositoryRoot: repository,
      startedAt: "2026-12-07T10:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });

    const elsewhere = temporary();
    trackerIdentity.mockImplementation((launchDir) => (launchDir === elsewhere ? "github:acme/other" : tracker));
    hook.handle("claude-code", payload(elsewhere, "flight-rules mission stop epic 352"));

    expect(store.read("claude-code", "session-1")).toMatchObject({ scope: "epic", id: "352" });
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeDefined();
  });

  it("applies every transition in order so the marker reflects the final state", () => {
    const { store, hook, repository } = setup();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 1 && flight-rules mission stop"));
    expect(store.read("claude-code", "session-1")).toBeUndefined();

    hook.handle("claude-code", payload(repository, "flight-rules mission stop && flight-rules mission start epic 2"));
    expect(store.read("claude-code", "session-1")).toMatchObject({ scope: "epic", id: "2" });
  });

  it("ignores mission commands the shell may have skipped", () => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));

    hook.handle("claude-code", payload(repository, "true || flight-rules mission stop"));
    expect(store.read("claude-code", "session-1")).toMatchObject({ id: "352" });

    hook.handle("claude-code", payload(repository, "false && flight-rules mission start epic 9; true"));
    expect(store.read("claude-code", "session-1")).toMatchObject({ id: "352" });
  });

  it("accepts a Codex shell command given as an argument list", () => {
    const { store, hook, repository } = setup();

    hook.handle("codex", payload(repository, "", { tool_input: { command: ["bash", "-lc", "flight-rules mission start epic 5"] } }));

    expect(store.read("codex", "session-1")?.id).toBe("5");
  });

  it("never writes or removes a marker for a sub-agent payload", () => {
    const { store, hook, repository } = setup();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352", { agent_id: "agent-a" }));
    expect(store.read("claude-code", "session-1")).toBeUndefined();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 352"));
    hook.handle("claude-code", payload(repository, "flight-rules mission stop", { agent_id: "agent-a" }));
    expect(store.read("claude-code", "session-1")).toBeDefined();
  });

  it("ignores unrelated commands and non-shell tools", () => {
    const { store, hook, repository } = setup();

    hook.handle("claude-code", payload(repository, "git status"));
    hook.handle("claude-code", payload(repository, 'echo "flight-rules mission start epic 1"'));
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 1", { tool_name: "Read" }));

    expect(existsSync(store.folder())).toBe(false);
  });

  it.each([
    ["a non-zero exit code", { tool_response: { exit_code: 1 } }],
    ["an error flag", { tool_response: { is_error: true } }],
    ["a failure text", { tool_response: "Exit code: 2\nboom" }],
    ["a failure event", { hook_event_name: "PostToolUseFailure" }],
  ])("does nothing when the command failed with %s", (_name, extra) => {
    const { store, hook, repository } = setup();

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 1", extra));

    expect(existsSync(store.folder())).toBe(false);
  });

  it("keeps the marker when the stop command failed", () => {
    const { store, hook, repository } = setup();
    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 1"));

    hook.handle("claude-code", payload(repository, "flight-rules mission stop", { tool_response: { exit_code: 1 } }));

    expect(store.read("claude-code", "session-1")).toBeDefined();
  });

  it("writes a marker for a start outside a git repository, and clears the run and lease on stop from another directory", () => {
    const { store, runs, leases, hook } = setup();
    const outside = temporary();
    const elsewhere = temporary();
    const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: null, bases: {}, subset: null };
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "1", goAhead, settled: [] });
    const key = { kind: "scope", trackerIdentity: tracker, scope: "epic", id: "1" } as const;
    leases.acquire(undefined, key, new SessionLeaseHolders().forSession("claude-code", "session-1"), 60_000);

    hook.handle("claude-code", payload(outside, "flight-rules mission start epic 1"));
    const marker = store.read("claude-code", "session-1");
    expect(marker).toMatchObject({ scope: "epic", id: "1", launchDir: outside, trackerIdentity: tracker });
    expect(marker?.repositoryRoot).toBeUndefined();

    hook.handle("claude-code", payload(elsewhere, "flight-rules mission stop epic 1"));
    expect(store.read("claude-code", "session-1")).toBeUndefined();
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "1" })).toBeUndefined();
    expect(leases.read(undefined, key)).toBeUndefined();
  });

  it("still writes the marker, without a tracker identity, when the tracker cannot be resolved", () => {
    const { store, hook, trackerIdentity, repository } = setup();
    trackerIdentity.mockReturnValue(undefined);

    hook.handle("claude-code", payload(repository, "flight-rules mission start epic 1"));

    expect(store.read("claude-code", "session-1")?.trackerIdentity).toBeUndefined();
  });

  it.each([null, "text", 3, {}, { session_id: "s" }, { session_id: "s", tool_name: "Bash", tool_input: { command: 4 } }])(
    "does nothing for the malformed payload %j",
    (bad) => {
      const { store, hook } = setup();
      expect(() => hook.handle("claude-code", bad)).not.toThrow();
      expect(existsSync(store.folder())).toBe(false);
    },
  );

  it("never throws when the marker cannot be written", () => {
    const { hook, repository, state } = setup();
    execFileSync("touch", [join(state, "missions")]);

    expect(() => hook.handle("claude-code", payload(repository, "flight-rules mission start epic 1"))).not.toThrow();
    expect(readdirSync(state)).toEqual(["missions"]);
  });
});

describe("hook mission-marker command", () => {
  const run = async (args: string[], stdin: string, hook: MissionMarkerHook) => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      await createHookCommand(undefined, () => Promise.resolve(stdin), undefined, () => hook).parseAsync(["mission-marker", ...args], {
        from: "user",
      });
      return write.mock.calls.length;
    } finally {
      write.mockRestore();
    }
  };

  it("records the marker for the harness flag and prints nothing", async () => {
    const { store, hook, repository } = setup();

    const printed = await run(["--harness", "codex"], JSON.stringify(payload(repository, "flight-rules mission start epic 8")), hook);

    expect(printed).toBe(0);
    expect(store.read("codex", "session-1")?.id).toBe("8");
  });

  it("swallows invalid JSON and an unknown harness", async () => {
    const { store, hook, repository } = setup();

    expect(await run([], "{not json", hook)).toBe(0);
    expect(await run(["--harness", "other"], JSON.stringify(payload(repository, "flight-rules mission start epic 8")), hook)).toBe(0);

    expect(existsSync(store.folder())).toBe(false);
  });
});
