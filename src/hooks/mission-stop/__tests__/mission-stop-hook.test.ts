import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MissionMarker } from "../../mission-marker/mission-marker.schema.js";
import { MissionMarkerStore } from "../../mission-marker/mission-marker-store.js";
import { MissionRunStore } from "../../../tasks/mission-run/mission-run-store.js";
import { FlightRulesHome } from "../../../shared/flight-rules-home/flight-rules-home.js";
import { RepositoryLeaseStore } from "../../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../../git/repository-lease/session-lease-holders.js";
import type { MissionAction, MissionItem, MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";
import { MissionStopHook, type MissionStatusFunction, type StartSweepFunction } from "../mission-stop-hook.js";

const directories: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const item = (id: string, action: MissionAction): MissionItem => ({
  ticket: { id, title: `Ticket ${id}`, status: "todo", epicId: "100", repository: null },
  wave: 0,
  repository: null,
  clonePath: null,
  action,
  pr: null,
  reasons: [{ code: "ready-to-start", detail: "" }],
  excludedBy: null,
});

type Buckets = Partial<Pick<MissionSnapshot, "startable" | "inFlight" | "mergeable" | "awaitingHuman" | "blocked">>;

const status = (buckets: Buckets, complete = false): MissionSnapshot => {
  const full = { startable: [], inFlight: [], mergeable: [], awaitingHuman: [], blocked: [], ...buckets };
  const agentActions = new Set([...full.startable, ...full.inFlight, ...full.mergeable].map((entry) => entry.action));
  const next = (["start", "merge", "remediate", "close"] as const).filter((action) => agentActions.has(action));
  return {
    v: 1,
    scope: { kind: "epic", id: "100", title: "Epic" },
    epicInFlight: null,
    complete,
    next,
    counts: { startable: 0, inFlight: 0, mergeable: 0, awaitingHuman: 0, blocked: 0, done: 0 },
    ...full,
    done: [],
    cycles: [],
    crossEpicEdges: [],
    repositories: [],
    warnings: [],
    run: null,
  };
};

const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: "main", bases: {}, subset: null };
const tracker = "github:acme/widgets";
const trackerIdentity = (): string => tracker;
const leasesIn = (state: string): RepositoryLeaseStore => new RepositoryLeaseStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: state } }) });

const stopPayload = { session_id: "s1", hook_event_name: "Stop", stop_hook_active: false };

const storeLegacyRuns = (runs: MissionRunStore, roots: string[]): void => {
  mkdirSync(runs.folder(), { recursive: true });
  for (const root of roots) {
    const digest = createHash("sha256").update(JSON.stringify([root, "epic", "100"])).digest("hex").slice(0, 32);
    writeFileSync(join(runs.folder(), `${digest}.json`), JSON.stringify({ v: 1, repositoryRoot: root, scope: "epic", id: "100", goAhead, settled: [] }));
  }
};

const setup = (statusFn: MissionStatusFunction, armed = true) => {
  const state = mkdtempSync(join(tmpdir(), "flight-rules-mission-stop-"));
  directories.push(state);
  const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
  const runs = new MissionRunStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
  if (armed) {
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
  }
  const startSweep = vi.fn<StartSweepFunction>();
  const leases = leasesIn(state);
  return { markers, runs, leases, startSweep, hook: new MissionStopHook({ markers, runs, leases, trackerIdentity, status: statusFn, startSweep, deadlineMs: 50 }) };
};

describe("MissionStopHook", () => {
  it("allows a session without a marker and never computes status", async () => {
    const statusFn = vi.fn<MissionStatusFunction>();
    const { hook } = setup(statusFn, false);
    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();
    expect(statusFn).not.toHaveBeenCalled();
  });

  it("computes status for the marker's scope, id and repository root", async () => {
    const statusFn = vi.fn<MissionStatusFunction>().mockResolvedValue(status({ startable: [item("7", "start")] }));
    const { hook } = setup(statusFn);
    await hook.handle("claude-code", stopPayload);
    expect(statusFn).toHaveBeenCalledWith("epic", "100", "/repo");
  });

  it("computes status from the marker's launch directory, and sweeps nothing for a launch outside a repository", async () => {
    const statusFn = vi.fn<MissionStatusFunction>().mockResolvedValue(status({}, true));
    const state = mkdtempSync(join(tmpdir(), "flight-rules-mission-stop-"));
    directories.push(state);
    const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    markers.write({ v: 1, harness: "claude-code", sessionId: "s1", scope: "epic", id: "100", launchDir: "/elsewhere", trackerIdentity: tracker, startedAt: "2026-12-06T14:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
    const startSweep = vi.fn<StartSweepFunction>();
    const hook = new MissionStopHook({ markers, leases: leasesIn(state), trackerIdentity, status: statusFn, startSweep, deadlineMs: 50 });

    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();

    expect(statusFn).toHaveBeenCalledWith("epic", "100", "/elsewhere");
    expect(startSweep).not.toHaveBeenCalled();
    expect(markers.read("claude-code", "s1")).toBeUndefined();
  });

  const blockingCases: [string, Buckets][] = [
    ["start", { startable: [item("7", "start")] }],
    ["merge", { mergeable: [item("7", "merge")] }],
    ["remediate", { inFlight: [item("7", "remediate")] }],
    ["close", { inFlight: [item("7", "close")] }],
  ];
  it.each(blockingCases)("blocks while a %s item remains", async (action, buckets) => {
    const { hook } = setup(() => Promise.resolve(status(buckets)));
    const output = await hook.handle("claude-code", stopPayload);
    expect(output?.decision).toBe("block");
    expect(output?.reason).toContain(`#7 ${action}`);
    expect(output?.reason).toContain("before stopping");
  });

  it("lists at most five items, mergeable first, then in-flight, then startable", async () => {
    const buckets = {
      startable: [item("5", "start"), item("6", "start")],
      inFlight: [item("3", "remediate"), item("4", "close"), item("99", "wait")],
      mergeable: [item("1", "merge"), item("2", "merge")],
    };
    const { hook } = setup(() => Promise.resolve(status(buckets)));
    const reason = (await hook.handle("claude-code", stopPayload))?.reason ?? "";
    expect(reason).toContain("#1 merge\n#2 merge\n#3 remediate\n#4 close\n#5 start");
    expect(reason).not.toContain("#6");
    expect(reason).not.toContain("#99");
    expect(reason).toContain("and 1 more");
  });

  it.each<[string, Buckets]>([
    ["wait", { inFlight: [item("1", "wait")] }],
    ["human", { awaitingHuman: [item("2", "human")] }],
    ["blocked", { blocked: [item("3", "none")] }],
    ["mixed", { inFlight: [item("1", "wait")], awaitingHuman: [item("2", "human")], blocked: [item("3", "none")] }],
  ])("allows when only %s items remain", async (_kind, buckets) => {
    const waiting = status(buckets);
    const { hook } = setup(() => Promise.resolve(waiting));
    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();
  });

  it("releases the session's scope lease when the mission is complete, and keeps it while work remains", async () => {
    const repository = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-mission-stop-repo-")));
    directories.push(repository);
    execFileSync("git", ["init", "--quiet"], { cwd: repository });
    const state = mkdtempSync(join(tmpdir(), "flight-rules-mission-stop-"));
    directories.push(state);
    const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    markers.write({ v: 1, harness: "claude-code", sessionId: "s1", scope: "epic", id: "100", repositoryRoot: repository, startedAt: "2026-12-06T14:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
    const leases = leasesIn(state);
    const key = { kind: "scope", trackerIdentity: tracker, scope: "epic", id: "100" } as const;
    leases.acquire(repository, key, new SessionLeaseHolders().forSession("claude-code", "s1"), 60_000);
    const runs = new MissionRunStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    const pending = new MissionStopHook({ markers, runs, leases, trackerIdentity, status: () => Promise.resolve(status({ startable: [item("1", "start")] })), deadlineMs: 50 });
    const finished = new MissionStopHook({ markers, leases, trackerIdentity, status: () => Promise.resolve(status({}, true)), startSweep: vi.fn(), deadlineMs: 50 });

    await pending.handle("claude-code", stopPayload);
    expect(leases.read(repository, key)).toBeDefined();

    await finished.handle("claude-code", stopPayload);
    expect(leases.read(repository, key)).toBeUndefined();
  });

  it("removes the marker and the stored run when the mission is complete", async () => {
    const { hook, markers, runs } = setup(() => Promise.resolve(status({}, true)));
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "100", goAhead, settled: [] });
    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();
    expect(markers.read("claude-code", "s1")).toBeUndefined();
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "100" })).toBeUndefined();
    expect(readdirSync(markers.folder())).toEqual([]);
  });

  it("starts one detached worktree sweep for the mission when it is complete, and none while work remains", async () => {
    const repository = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-mission-stop-repo-")));
    directories.push(repository);
    execFileSync("git", ["init", "--quiet"], { cwd: repository });
    const state = mkdtempSync(join(tmpdir(), "flight-rules-mission-stop-"));
    directories.push(state);
    const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
    markers.write({ v: 1, harness: "claude-code", sessionId: "s1", scope: "epic", id: "100", repositoryRoot: repository, startedAt: "2026-12-06T14:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });
    const startSweep = vi.fn<StartSweepFunction>();
    const finished = new MissionStopHook({ markers, leases: leasesIn(state), trackerIdentity, status: () => Promise.resolve(status({}, true)), startSweep, deadlineMs: 50 });

    await finished.handle("claude-code", stopPayload);
    expect(startSweep).toHaveBeenCalledTimes(1);
    expect(startSweep).toHaveBeenCalledWith("epic", "100", repository);

    const pending = setup(() => Promise.resolve(status({ startable: [item("1", "start")] })));
    await pending.hook.handle("claude-code", stopPayload);
    expect(pending.startSweep).not.toHaveBeenCalled();
  });

  it("starts one detached sweep per recorded repository, once each, including the one it launched from", async () => {
    const { markers, runs, startSweep, hook } = setup(() => Promise.resolve(status({}, true)));
    markers.write({
      ...(markers.read("claude-code", "s1") as MissionMarker),
      repositories: [{ repository: "acme/widgets", mainCheckout: "/repo" }, { repository: "acme/gadgets", mainCheckout: "/gadgets" }],
    });
    runs.write({
      v: 2,
      trackerIdentity: tracker,
      scope: "epic",
      id: "100",
      goAhead,
      settled: [],
      repositories: [{ repository: "acme/gadgets", mainCheckout: "/gadgets" }, { repository: "acme/tools", mainCheckout: "/tools" }],
    });

    await hook.handle("claude-code", stopPayload);

    expect(startSweep.mock.calls).toEqual([
      ["epic", "100", "/repo"],
      ["epic", "100", "/gadgets"],
      ["epic", "100", "/tools"],
    ]);
  });

  it("leaves no run file when the complete mission's one legacy run is stored under another checkout", async () => {
    const { runs, hook } = setup(() => Promise.resolve(status({}, true)));
    storeLegacyRuns(runs, ["/legacy-a"]);

    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();

    expect(readdirSync(runs.folder())).toEqual([]);
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "100" })).toBeUndefined();
  });

  it("still clears the marker and run and sweeps the launch root when two legacy runs make the stored run ambiguous", async () => {
    const { markers, runs, leases, startSweep, hook } = setup(() => Promise.resolve(status({}, true)));
    storeLegacyRuns(runs, ["/legacy-a", "/legacy-b"]);
    const holder = new SessionLeaseHolders().forSession("claude-code", "s1");
    leases.acquire("/repo", { kind: "scope", trackerIdentity: tracker, scope: "epic", id: "100" }, holder, 600_000);

    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();

    expect(markers.read("claude-code", "s1")).toBeUndefined();
    expect(leases.listScopes("/repo")).toEqual([]);
    expect(startSweep.mock.calls).toEqual([["epic", "100", "/repo"]]);
  });

  it("leaves holding settled items and tickets outside the subset out of the block", async () => {
    const excluded = (first: MissionItem["excludedBy"], second: MissionItem["excludedBy"]): MissionSnapshot =>
      status({ mergeable: [{ ...item("7", "merge"), excludedBy: first }], startable: [{ ...item("8", "start"), excludedBy: second }] });

    const held = setup(() => Promise.resolve(excluded("settled", null)));
    expect(await held.hook.handle("claude-code", stopPayload)).toEqual({ decision: "block", reason: expect.not.stringContaining("#7") as unknown });
    expect((await setup(() => Promise.resolve(excluded("settled", null))).hook.handle("claude-code", stopPayload))?.reason).toContain("#8 start");

    const released = setup(() => Promise.resolve(excluded(null, null)));
    expect((await released.hook.handle("claude-code", stopPayload))?.reason).toContain("#7 merge");

    const outside = setup(() => Promise.resolve(excluded("settled", "subset")));
    expect(await outside.hook.handle("claude-code", stopPayload)).toBeUndefined();
  });

  const held = { at: "2026-12-07T12:00:00Z", by: null };

  it("allows a held run to stop while work remains, keeping the marker, run and lease and resetting the guard", async () => {
    const { hook, markers, runs, leases, startSweep } = setup(() => Promise.resolve(status({ startable: [item("7", "start")] })));
    const key = { trackerIdentity: tracker, scope: "epic", id: "100" } as const;
    runs.write({ v: 2, ...key, goAhead, settled: [], held });
    leases.acquire("/repo", { kind: "scope", ...key }, new SessionLeaseHolders().forSession("claude-code", "s1"), 600_000);
    markers.update("claude-code", "s1", { consecutiveBlocks: 2, lastFingerprint: "earlier" });

    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();

    expect(markers.read("claude-code", "s1")).toMatchObject({ consecutiveBlocks: 0, lastFingerprint: null });
    expect(runs.read(key)?.held).toEqual(held);
    expect(leases.listScopes("/repo")).toHaveLength(1);
    expect(startSweep).not.toHaveBeenCalled();
  });

  it("cleans up a held run that is complete", async () => {
    const { hook, markers, runs } = setup(() => Promise.resolve(status({}, true)));
    runs.write({ v: 2, trackerIdentity: tracker, scope: "epic", id: "100", goAhead, settled: [], held });

    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();

    expect(markers.read("claude-code", "s1")).toBeUndefined();
    expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "100" })).toBeUndefined();
  });

  it("allows after three consecutive blocks with an unchanged fingerprint and resets the count", async () => {
    const { hook, markers } = setup(() => Promise.resolve(status({ startable: [item("7", "start")] })));
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect((await hook.handle("claude-code", stopPayload))?.decision).toBe("block");
      expect(markers.read("claude-code", "s1")?.consecutiveBlocks).toBe(attempt);
    }
    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();
    expect(markers.read("claude-code", "s1")?.consecutiveBlocks).toBe(0);
    expect((await hook.handle("claude-code", stopPayload))?.decision).toBe("block");
  });

  it("resets the count when the next items change", async () => {
    let current = status({ startable: [item("7", "start")] });
    const { hook, markers } = setup(() => Promise.resolve(current));
    await hook.handle("claude-code", stopPayload);
    await hook.handle("claude-code", stopPayload);
    expect(markers.read("claude-code", "s1")?.consecutiveBlocks).toBe(2);

    current = status({ mergeable: [item("8", "merge")] });
    expect((await hook.handle("claude-code", stopPayload))?.decision).toBe("block");
    expect(markers.read("claude-code", "s1")?.consecutiveBlocks).toBe(1);
  });

  it("allows when the status service throws, leaving the marker alone", async () => {
    const { hook, markers } = setup(() => Promise.reject(new Error("tracker down")));
    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();
    expect(markers.read("claude-code", "s1")?.consecutiveBlocks).toBe(0);
  });

  it("allows when status exceeds the deadline", async () => {
    const { hook } = setup(() => new Promise<MissionSnapshot>(() => undefined));
    expect(await hook.handle("claude-code", stopPayload)).toBeUndefined();
  });

  it.each([[undefined], ["{not json"], [{ session_id: "s1" }], [{ hook_event_name: "Stop" }], [{ session_id: "s1", hook_event_name: "SessionEnd" }], [{ session_id: "s1", hook_event_name: "Stop", agent_id: "worker-1" }]])(
    "allows a malformed or sub-agent payload %j",
    async (payload) => {
      const statusFn = vi.fn<MissionStatusFunction>();
      const { hook } = setup(statusFn);
      expect(await hook.handle("claude-code", payload)).toBeUndefined();
      expect(statusFn).not.toHaveBeenCalled();
    },
  );
});
