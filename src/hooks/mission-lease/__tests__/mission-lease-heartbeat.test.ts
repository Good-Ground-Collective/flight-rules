import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FlightRulesHome } from "../../../shared/flight-rules-home/flight-rules-home.js";
import { RepositoryLeaseStore } from "../../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../../git/repository-lease/session-lease-holders.js";
import type { LeaseKey } from "../../../git/repository-lease/repository-lease.schema.js";
import { createHookCommand } from "../../commands/hook/command.js";
import { MissionMarkerStore } from "../../mission-marker/mission-marker-store.js";
import { SubagentStatusRecorder } from "../../subagent-status/subagent-status.js";
import { MissionLeaseHeartbeat } from "../mission-lease-heartbeat.js";

const directories: string[] = [];
const temporary = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-heartbeat-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const key: LeaseKey = { kind: "scope", scope: "epic", id: "449" };
const second = 1000;

const setup = () => {
  const state = temporary();
  const repository = temporary();
  execFileSync("git", ["init", "--quiet"], { cwd: repository });
  const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
  const leases = new RepositoryLeaseStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: state } }) });
  const holders = new SessionLeaseHolders({ host: "host-a" });
  const heartbeat = new MissionLeaseHeartbeat({ markers, leases, holders });
  const armSession = (sessionId: string): void => {
    markers.write({ v: 1, harness: "claude-code", sessionId, scope: "epic", id: "449", repositoryRoot: repository, startedAt: "2026-12-10T10:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
  };
  const holder = holders.forSession("claude-code", "s1");
  const payload = (extra: Record<string, unknown> = {}) => ({ hook_event_name: "PostToolUse", session_id: "s1", cwd: repository, tool_name: "Read", ...extra });
  const armOutsideRepository = (sessionId: string, launchDir: string): void => {
    markers.write({ v: 1, harness: "claude-code", sessionId, scope: "epic", id: "449", launchDir, trackerIdentity: "github:acme/widgets", startedAt: "2026-12-10T10:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
  };
  return { heartbeat, leases, holder, repository, armSession, armOutsideRepository, payload, markers, holders };
};

describe("MissionLeaseHeartbeat", () => {
  it("renews nothing for a session without a marker that holds no lease", () => {
    const { heartbeat, leases, repository, payload } = setup();
    const renew = vi.spyOn(leases, "renew");

    heartbeat.handle("claude-code", payload());

    expect(renew).not.toHaveBeenCalled();
    expect(leases.read(repository, key)).toBeUndefined();
  });

  it("renews the session's scope lease at most every 30 seconds", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, repository, armSession, payload } = setup();
    armSession("s1");
    leases.acquire(repository, key, holder, 10 * 60 * second);
    const renew = vi.spyOn(leases, "renew");

    vi.setSystemTime(new Date("2026-12-10T10:00:20Z"));
    heartbeat.handle("claude-code", payload());
    expect(renew).not.toHaveBeenCalled();

    vi.setSystemTime(new Date("2026-12-10T10:00:31Z"));
    heartbeat.handle("claude-code", payload());
    expect(renew).toHaveBeenCalledTimes(1);
    expect(leases.read(repository, key)).toMatchObject({ renewedAt: "2026-12-10T10:00:31.000Z", expiresAt: "2026-12-10T10:10:31.000Z" });

    vi.setSystemTime(new Date("2026-12-10T10:00:50Z"));
    heartbeat.handle("claude-code", payload());
    expect(renew).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-10T10:01:02Z"));
    heartbeat.handle("claude-code", payload());
    expect(renew).toHaveBeenCalledTimes(2);
  });

  it("renews on a sub-agent's tool call, which carries the parent's session id", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, repository, armSession, payload } = setup();
    armSession("s1");
    leases.acquire(repository, key, holder, 10 * 60 * second);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload({ agent_id: "agent-7" }));

    expect(leases.read(repository, key)?.expiresAt).toBe("2026-12-10T10:15:00.000Z");
  });

  it("renews through the marker's repository even when the tool call ran inside another repository", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, repository, armSession, payload } = setup();
    const other = temporary();
    execFileSync("git", ["init", "--quiet"], { cwd: other });
    armSession("s1");
    leases.acquire(repository, key, holder, 10 * 60 * second);
    const list = vi.spyOn(leases, "listScopes");

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload({ cwd: other }));

    expect(leases.read(repository, key)?.renewedAt).toBe("2026-12-10T10:05:00.000Z");
    expect(list.mock.calls.every(([cwd]) => cwd === repository)).toBe(true);
    expect(existsSync(join(other, ".git", "flight-rules"))).toBe(false);
  });

  it("renews a scope lease kept in the flight-rules home, for a mission launched outside any repository", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, armOutsideRepository, payload } = setup();
    const launchDir = temporary();
    const homeKey: LeaseKey = { kind: "scope", trackerIdentity: "github:acme/widgets", scope: "epic", id: "449" };
    armOutsideRepository("s1", launchDir);
    leases.acquire(undefined, homeKey, holder, 10 * 60 * second);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload({ cwd: launchDir }));

    expect(leases.read(undefined, homeKey)?.expiresAt).toBe("2026-12-10T10:15:00.000Z");
  });

  it("renews a scope lease that still lives in the git common directory alongside one in the home", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, repository, armSession, payload } = setup();
    const homeKey: LeaseKey = { kind: "scope", trackerIdentity: "github:acme/widgets", scope: "epic", id: "450" };
    armSession("s1");
    leases.acquire(repository, key, holder, 10 * 60 * second);
    leases.acquire(repository, homeKey, holder, 10 * 60 * second);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload());

    expect(leases.read(repository, key)?.renewedAt).toBe("2026-12-10T10:05:00.000Z");
    expect(leases.read(repository, homeKey)?.renewedAt).toBe("2026-12-10T10:05:00.000Z");
    expect(leases.listScopes(repository).map((lease) => lease.trackerIdentity)).toEqual(["github:acme/widgets", undefined]);
  });

  it("leaves a lease another session holds alone", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holders, repository, armSession, payload } = setup();
    armSession("s1");
    leases.acquire(repository, key, holders.forSession("codex", "s2"), 10 * 60 * second);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload());

    expect(leases.read(repository, key)?.renewedAt).toBe("2026-12-10T10:00:00.000Z");
  });

  it("ignores events that are not tool calls and malformed payloads, and never throws", () => {
    const { heartbeat, leases, armSession } = setup();
    armSession("s1");
    const read = vi.spyOn(leases, "listScopes");

    expect(() => heartbeat.handle("claude-code", { hook_event_name: "SubagentStart", session_id: "s1" })).not.toThrow();
    expect(() => heartbeat.handle("claude-code", "nonsense")).not.toThrow();
    expect(read).not.toHaveBeenCalled();

    read.mockImplementation(() => {
      throw new Error("disk");
    });
    expect(() => heartbeat.handle("claude-code", { hook_event_name: "PostToolUse", session_id: "s1" })).not.toThrow();
  });

  it("renews every lease the session holds from its tool call's repository when it has no marker, and no other", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, holders, repository, payload } = setup();
    const second: LeaseKey = { kind: "scope", scope: "epic", id: "450" };
    const foreign: LeaseKey = { kind: "scope", scope: "initiative", id: "9" };
    leases.acquire(repository, key, holder, 10 * 60 * 1000);
    leases.acquire(repository, second, holder, 10 * 60 * 1000);
    leases.acquire(repository, foreign, holders.forSession("codex", "s2"), 10 * 60 * 1000);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload());

    expect(leases.read(repository, key)?.renewedAt).toBe("2026-12-10T10:05:00.000Z");
    expect(leases.read(repository, second)?.renewedAt).toBe("2026-12-10T10:05:00.000Z");
    expect(leases.read(repository, foreign)?.renewedAt).toBe("2026-12-10T10:00:00.000Z");
  });

  it("finds a markerless session's leases from a linked worktree", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, repository, payload } = setup();
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-q", "-m", "root"], { cwd: repository });
    const worktree = join(temporary(), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "side", worktree], { cwd: repository });
    leases.acquire(repository, key, holder, 10 * 60 * 1000);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    heartbeat.handle("claude-code", payload({ cwd: worktree }));

    expect(leases.read(repository, key)?.renewedAt).toBe("2026-12-10T10:05:00.000Z");
  });

  it("runs from the subagent-status hook command on the same payload", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const { heartbeat, leases, holder, repository, armSession, payload } = setup();
    armSession("s1");
    leases.acquire(repository, key, holder, 10 * 60 * second);
    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    const recorder = new SubagentStatusRecorder({ env: { XDG_STATE_HOME: temporary() } });

    await createHookCommand(undefined, () => Promise.resolve(JSON.stringify(payload())), () => recorder, undefined, undefined, undefined, () => heartbeat)
      .exitOverride()
      .parseAsync(["subagent-status"], { from: "user" });

    expect(leases.read(repository, key)?.expiresAt).toBe("2026-12-10T10:15:00.000Z");
  });
});
