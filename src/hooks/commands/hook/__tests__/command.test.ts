import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommitGuard } from "../../../commit-guard/commit-guard.js";
import { PreBashHook } from "../../../pre-bash/pre-bash.js";
import { MissionMarkerStore } from "../../../mission-marker/mission-marker-store.js";
import { MissionStopHook } from "../../../mission-stop/mission-stop-hook.js";
import { createHookCommand } from "../command.js";
import { MissionRunStore } from "../../../../tasks/mission-run/mission-run-store.js";

const isolatedRuns = (state: string) => ({
  runs: new MissionRunStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } }),
  trackerIdentity: (): string => "github:acme/widgets",
});

describe("hook guard-commit", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const run = async (
    stdin: string,
    guard = new CommitGuard({ isConfigured: () => true, env: {} }),
    subcommand = "guard-commit",
  ): Promise<string> => {
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await createHookCommand(
      () => new PreBashHook({ guard }),
      () => Promise.resolve(stdin),
    )
      .exitOverride()
      .parseAsync([subcommand], { from: "user" });
    return output.mock.calls.map(([chunk]) => String(chunk)).join("");
  };

  it("prints a PreToolUse deny decision for a raw git commit", async () => {
    const out = await run(JSON.stringify({ tool_name: "Bash", tool_input: { command: "git commit -m x" }, cwd: "/repo" }));
    expect(JSON.parse(out)).toMatchObject({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny" },
    });
  });

  it("prints nothing for an allowed command", async () => {
    expect(await run(JSON.stringify({ tool_name: "Bash", tool_input: { command: "git status" } }))).toBe("");
  });

  it("prints nothing and does not throw on invalid JSON", async () => {
    expect(await run("{not json")).toBe("");
  });

  it("pre-bash prints an updatedInput that strips Claude trailers and keeps other fields", async () => {
    const command = 'gh pr create --title t --body "$(cat <<\'EOF\'\nWhy.\n\nhttps://claude.ai/code/session_abc123\nEOF\n)"';
    const out = await run(
      JSON.stringify({ tool_name: "Bash", tool_input: { command, description: "Open PR" } }),
      new CommitGuard({ isConfigured: () => false, env: {} }),
      "pre-bash",
    );
    const parsed = JSON.parse(out) as { hookSpecificOutput: { updatedInput: { command: string; description: string } } };
    expect(parsed.hookSpecificOutput.updatedInput.description).toBe("Open PR");
    expect(parsed.hookSpecificOutput.updatedInput.command).not.toContain("claude.ai/code/session");
    expect(parsed.hookSpecificOutput).not.toHaveProperty("permissionDecision");
  });
});

describe("hook mission-stop", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const run = async (stdin: string, hook: MissionStopHook, args: string[] = [], endProcess = vi.fn()): Promise<string> => {
    const output = vi.spyOn(process.stdout, "write").mockImplementation(((_chunk: unknown, callback?: () => void) => {
      callback?.();
      return true;
    }) as typeof process.stdout.write);
    await createHookCommand(
      undefined,
      () => Promise.resolve(stdin),
      undefined,
      undefined,
      () => hook,
      endProcess,
    )
      .exitOverride()
      .parseAsync(["mission-stop", ...args], { from: "user" });
    return output.mock.calls.map(([chunk]) => String(chunk)).join("");
  };

  const markerFor = (state: string): MissionMarkerStore => {
    const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    markers.write({
      v: 1,
      harness: "claude-code",
      sessionId: "s1",
      scope: "epic",
      id: "100",
      repositoryRoot: "/repo",
      startedAt: "2026-12-06T14:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
    return markers;
  };

  const hookFor = (state: string, status: () => Promise<never>): MissionStopHook =>
    new MissionStopHook({ markers: new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } }), ...isolatedRuns(state), status });

  it("prints nothing for a session without a marker and on invalid JSON", async () => {
    const state = mkdtempSync(join(tmpdir(), "flight-rules-hook-command-"));
    const status = vi.fn<() => Promise<never>>();
    const payload = JSON.stringify({ session_id: "s1", hook_event_name: "Stop" });
    expect(await run(payload, hookFor(state, status))).toBe("");
    expect(await run("{not json", hookFor(state, status))).toBe("");
    expect(status).not.toHaveBeenCalled();
    rmSync(state, { recursive: true, force: true });
  });

  it("prints the block decision for the harness named by --harness", async () => {
    const state = mkdtempSync(join(tmpdir(), "flight-rules-hook-command-"));
    const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    markers.write({
      v: 1,
      harness: "codex",
      sessionId: "s1",
      scope: "epic",
      id: "100",
      repositoryRoot: "/repo",
      startedAt: "2026-12-06T14:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
    const status = vi.fn().mockResolvedValue({
      complete: false,
      next: ["merge"],
      startable: [],
      inFlight: [],
      awaitingHuman: [],
      blocked: [],
      mergeable: [{ ticket: { id: "7" }, action: "merge" }],
    });
    const out = await run(JSON.stringify({ session_id: "s1", hook_event_name: "Stop" }), new MissionStopHook({ markers, ...isolatedRuns(state), status }), ["--harness", "codex"]);
    expect(JSON.parse(out)).toMatchObject({ decision: "block", reason: expect.stringContaining("#7 merge") });
    rmSync(state, { recursive: true, force: true });
  });

  it("ends the process after the answer is written, on every path", async () => {
    const state = mkdtempSync(join(tmpdir(), "flight-rules-hook-command-"));
    const payload = JSON.stringify({ session_id: "s1", hook_event_name: "Stop" });
    const status = vi.fn<() => Promise<never>>();

    const silent = vi.fn();
    await run(payload, hookFor(state, status), [], silent);
    await run("{not json", hookFor(state, status), [], silent);
    await run(payload, hookFor(state, status), ["--harness", "nope"], silent);
    expect(silent).toHaveBeenCalledTimes(3);
    expect(silent).toHaveBeenCalledWith(0);

    const markers = markerFor(state);
    const blocking = vi.fn().mockResolvedValue({
      complete: false,
      next: ["merge"],
      startable: [],
      inFlight: [],
      awaitingHuman: [],
      blocked: [],
      mergeable: [{ ticket: { id: "7" }, action: "merge" }],
    });
    const ended = vi.fn();
    const out = await run(payload, new MissionStopHook({ markers, ...isolatedRuns(state), status: blocking }), [], ended);
    expect(JSON.parse(out)).toMatchObject({ decision: "block" });
    expect(ended).toHaveBeenCalledExactlyOnceWith(0);
    rmSync(state, { recursive: true, force: true });
  });

  it("does not end the process before the answer is flushed", async () => {
    const state = mkdtempSync(join(tmpdir(), "flight-rules-hook-command-"));
    const markers = markerFor(state);
    const status = vi.fn().mockResolvedValue({
      complete: false,
      next: ["merge"],
      startable: [],
      inFlight: [],
      awaitingHuman: [],
      blocked: [],
      mergeable: [{ ticket: { id: "7" }, action: "merge" }],
    });
    const endProcess = vi.fn();
    let flush: (() => void) | undefined;
    vi.spyOn(process.stdout, "write").mockImplementation(((_chunk: unknown, callback?: () => void) => {
      flush = callback;
      return true;
    }) as typeof process.stdout.write);
    await createHookCommand(
      undefined,
      () => Promise.resolve(JSON.stringify({ session_id: "s1", hook_event_name: "Stop" })),
      undefined,
      undefined,
      () => new MissionStopHook({ markers, ...isolatedRuns(state), status }),
      endProcess,
    )
      .exitOverride()
      .parseAsync(["mission-stop"], { from: "user" });
    expect(endProcess).not.toHaveBeenCalled();
    flush?.();
    expect(endProcess).toHaveBeenCalledWith(0);
    rmSync(state, { recursive: true, force: true });
  });

  it("ends the process shortly after --deadline-ms when status hangs, printing nothing", async () => {
    const state = mkdtempSync(join(tmpdir(), "flight-rules-hook-command-"));
    const markers = markerFor(state);
    const endProcess = vi.fn();
    const deadlines: number[] = [];
    const startedAt = Date.now();
    const out = await createHookCommandForDeadline(markers, deadlines, endProcess);
    expect(deadlines).toEqual([50]);
    expect(out).toBe("");
    expect(endProcess).toHaveBeenCalledExactlyOnceWith(0);
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    rmSync(state, { recursive: true, force: true });
  });

  it.each(["0", "-5", "abc", "1.5", ""])("allows the stop silently for an invalid --deadline-ms %j", async (value) => {
    const state = mkdtempSync(join(tmpdir(), "flight-rules-hook-command-"));
    const status = vi.fn<() => Promise<never>>();
    const endProcess = vi.fn();
    const out = await run(
      JSON.stringify({ session_id: "s1", hook_event_name: "Stop" }),
      hookFor(state, status),
      ["--deadline-ms", value],
      endProcess,
    );
    expect(out).toBe("");
    expect(status).not.toHaveBeenCalled();
    expect(endProcess).toHaveBeenCalledWith(0);
    rmSync(state, { recursive: true, force: true });
  });
});

const createHookCommandForDeadline = async (
  markers: MissionMarkerStore,
  deadlines: number[],
  endProcess: () => void,
): Promise<string> => {
  const output = vi.spyOn(process.stdout, "write").mockImplementation(((_chunk: unknown, callback?: () => void) => {
    callback?.();
    return true;
  }) as typeof process.stdout.write);
  await createHookCommand(
    undefined,
    () => Promise.resolve(JSON.stringify({ session_id: "s1", hook_event_name: "Stop" })),
    undefined,
    undefined,
    (deadlineMs) => {
      deadlines.push(deadlineMs);
      return new MissionStopHook({ markers, deadlineMs, status: () => new Promise<never>(() => undefined) });
    },
    endProcess,
  )
    .exitOverride()
    .parseAsync(["mission-stop", "--deadline-ms", "50"], { from: "user" });
  return output.mock.calls.map(([chunk]) => String(chunk)).join("");
};
