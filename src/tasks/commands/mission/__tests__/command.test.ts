import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { missionIdLimit, missionTrustedLoginLength } from "@good-ground-collective/agentic-communication-standards";
import { NodeGitExecutor } from "../../../../git/git-executor/git-executor.js";
import { GitDirWorktreeRegistry } from "../../../../git/worktree-registry/git-dir-worktree-registry.js";
import { MissionRunError, createMissionCommand, missingSessionIdMessage } from "../command.js";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../../../../operations/operation-registry.js";
import { MissionMarkerStore } from "../../../../hooks/mission-marker/mission-marker-store.js";
import { FlightRulesHome } from "../../../../shared/flight-rules-home/flight-rules-home.js";
import { SessionLeaseHolders } from "../../../../git/repository-lease/session-lease-holders.js";
import { RepositoryLeaseStore } from "../../../../git/repository-lease/repository-lease-store.js";
import { MissionRunStore } from "../../../mission-run/mission-run-store.js";
import type { MissionRun } from "../../../mission-run/mission-run.schema.js";
import { MissionQuestionStore } from "../../../mission-question/mission-question-store.js";
import { GitRepositoryRootFinder } from "../../../../hooks/mission-marker/repository-root-finder.js";
import { MissionClassifier, type MissionClassifierInput, type MissionPullRequest, type MissionTicket } from "../../../mission-status/mission-classifier.js";
import { missionBaseLimit, missionRepositoryEntryLength, missionSnapshotSchema, type MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";

const unused = (): never => {
  throw new Error("not used by these commands");
};

const tracker = "github:acme/widgets";

const emptySweep = { removed: [], parked: [], kept: [], skipped: [] };

const directories: string[] = [];
const temporary = (prefix: string): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const pr = (ticket: string, headSha: string): MissionPullRequest => ({
  ticket,
  repository: null,
  number: 41,
  url: "https://example.test/pull/41",
  title: `feat(${ticket}): x`,
  state: "open",
  isDraft: false,
  headSha,
  headRefName: `feat/${ticket}-x`,
  baseRefName: "main",
  labels: [],
  mergeable: "MERGEABLE",
  mergeStateStatus: "CLEAN",
  checks: [],
  checksTruncated: false,
  unresolvedThreads: 0,
  outdatedThreads: 0,
  reviewerVerdict: null,
  reviewerUsageLimit: null,
});

/** A mission over one epic whose status runs the real classifier against the run stored for the checkout. */
const setup = () => {
  const state = temporary("flight-rules-mission-state-");
  const repository = temporary("flight-rules-mission-repo-");
  execFileSync("git", ["init", "--quiet"], { cwd: repository });
  const runs = new MissionRunStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state }, trackerIdentity: () => tracker });
  const markers = new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } });
  const questions = new MissionQuestionStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: state } }) });
  const leases = new RepositoryLeaseStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: state } }) });
  const world = { cwd: repository, head: "a".repeat(40), tracker, env: { CLAUDE_CODE_SESSION_ID: "session-1" } as Record<string, string> };
  const tickets: MissionTicket[] = [
    { id: "353", title: "Ready to merge", status: "in-review", epicId: "352", repository: null, blockedBy: [], resolvedRepository: null, repositoryProblem: null, clonePaths: [], cloneReason: null },
    { id: "354", title: "Ready to start", status: "todo", epicId: "352", repository: null, blockedBy: [], resolvedRepository: null, repositoryProblem: null, clonePaths: [], cloneReason: null },
  ];
  const status = (scope: "epic" | "initiative", id: string): MissionSnapshot => {
    const input: MissionClassifierInput = {
      scope: { kind: scope, id, title: "Epic" },
      epicOrder: ["352"],
      plan: { waves: [tickets.map((ticket) => ({ id: ticket.id, status: ticket.status, blockedBy: [], repository: null }))], crossEpicEdges: [], warnings: [] },
      tickets,
      externalBlockerStatus: {},
      prs: [pr("353", world.head)],
      decisions: { "#41": { status: "ready", headSha: world.head, method: "squash", deleteBranch: true } },
      run: runs.read({ trackerIdentity: world.tracker, scope, id }, new GitRepositoryRootFinder().findMain(world.cwd)) ?? null,
    };
    return new MissionClassifier().classify(input);
  };
  const registry = new MapOperationRegistry({
    operations: [
      {
        id: "mission-status",
        description: "mission status over the stored run",
        effects: ["read"],
        cli: { path: ["mission", "status"], aliases: [] },
        inputSchema: z.object({ scope: z.enum(["epic", "initiative"]), id: z.string() }),
        outputSchema: missionSnapshotSchema,
        handler: ({ scope, id }: { scope: "epic" | "initiative"; id: string }) => status(scope, id),
      },
    ],
    policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read"] }),
  });

  const run = async (args: string[]): Promise<Record<string, unknown>> => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      const command = createMissionCommand(unused, unused, () => ({}), registry, {
        runs,
        questions,
        markers,
        leases,
        trackerIdentity: () => world.tracker,
        directoryTrackerIdentity: () => tracker,
        env: world.env,
        cwd: () => world.cwd,
        now: () => new Date("2026-12-07T10:00:00.123Z"),
      });
      await command.parseAsync(args, { from: "user" });
      return JSON.parse(write.mock.calls.map(([chunk]) => String(chunk)).join("")) as Record<string, unknown>;
    } finally {
      write.mockRestore();
    }
  };
  const markSession = (sessionId: string, scope: "epic" | "initiative", id: string, harness: "claude-code" | "codex" = "claude-code"): void => {
    markers.write({
      v: 1,
      harness,
      sessionId,
      scope,
      id,
      repositoryRoot: new GitRepositoryRootFinder().findMain(world.cwd) ?? "",
      launchDir: world.cwd,
      trackerIdentity: world.tracker,
      startedAt: "2026-12-07T10:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
  };
  return { run, runs, questions, leases, markers, state, repository, world, markSession };
};

describe("createMissionCommand", () => {
  it("records the go-ahead with trusted logins, the base branch and a subset, and status returns it", async () => {
    const { run } = setup();

    const started = await run(["start", "epic", "352", "--trust", "reviewer", "--trust", "bot[bot]", "--trust", "reviewer", "--base", "main", "--subset", "353, 354,"]);
    const goAhead = { givenAt: "2026-12-07T10:00:00Z", trustedLogins: ["reviewer", "bot[bot]"], baseBranch: "main", bases: {}, subset: ["353", "354"] };
    expect(started).toEqual({ mission: "started", scope: "epic", id: "352", goAhead, lease: expect.objectContaining({ sessionId: "session-1", harness: "claude-code" }) });

    const status = await run(["status", "epic", "352"]);
    expect(status["run"]).toEqual({ goAhead, settled: [], held: null });
  });

  it("records a bare start as a go-ahead for the whole scope, and a bare stop clears the session's run", async () => {
    const { run, markSession } = setup();
    expect(await run(["start", "initiative", "FRT-9"])).toEqual({
      mission: "started",
      scope: "initiative",
      id: "FRT-9",
      goAhead: { givenAt: "2026-12-07T10:00:00Z", trustedLogins: [], baseBranch: null, bases: {}, subset: null },
      lease: expect.objectContaining({ sessionId: "session-1", harness: "claude-code" }),
    });
    markSession("session-1", "initiative", "FRT-9");
    expect(await run(["stop"])).toEqual({ mission: "stopped", cleared: [{ scope: "initiative", id: "FRT-9" }], sweep: emptySweep });
    expect((await run(["status", "initiative", "FRT-9"]))["run"]).toBeNull();
  });

  it("clears only the run named by this session's marker on a bare stop", async () => {
    const { run, markSession } = setup();
    await run(["start", "epic", "352"]);
    await run(["start", "initiative", "11"]);
    markSession("session-1", "epic", "352");
    markSession("session-2", "initiative", "11");

    expect(await run(["stop"])).toEqual({ mission: "stopped", cleared: [{ scope: "epic", id: "352" }], sweep: emptySweep });
    expect((await run(["status", "epic", "352"]))["run"]).toBeNull();
    expect((await run(["status", "initiative", "11"]))["run"]).not.toBeNull();
  });

  it("keys a bare stop on the tracker of a pre-upgrade marker's directory, not the current directory's", async () => {
    const { run, runs, world, repository, markers } = setup();
    world.tracker = "github:acme/other";
    await run(["start", "epic", "352"]);
    markers.write({
      v: 1,
      harness: "claude-code",
      sessionId: "session-1",
      scope: "epic",
      id: "352",
      repositoryRoot: new GitRepositoryRootFinder().findMain(repository) ?? "",
      startedAt: "2026-12-07T10:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });

    await run(["stop"]);
    expect(runs.read({ trackerIdentity: "github:acme/other", scope: "epic", id: "352" })).toBeDefined();
  });

  it("clears nothing on a bare stop without a session id and says why", async () => {
    const { run, world } = setup();
    await run(["start", "epic", "352"]);
    world.env = {};

    expect(await run(["stop"])).toEqual({
      mission: "stopped",
      cleared: [],
      reason: "no session id; pass <scope> <id> to stop a specific mission",
    });
    expect((await run(["status", "epic", "352"]))["run"]).not.toBeNull();
  });

  it("reads the codex marker on a bare stop when the session resolves with host codex", async () => {
    const { run, world, markSession } = setup();
    await run(["start", "epic", "352"]);
    world.env = { CODEX_SESSION_ID: "session-1" };
    markSession("session-1", "epic", "352", "codex");

    expect(await run(["stop"])).toEqual({ mission: "stopped", cleared: [{ scope: "epic", id: "352" }], sweep: emptySweep });
    expect((await run(["status", "epic", "352"]))["run"]).toBeNull();
  });

  it("does not read a claude-code marker for a codex session with the same id", async () => {
    const { run, world, markSession } = setup();
    await run(["start", "epic", "352"]);
    world.env = { CODEX_SESSION_ID: "session-1" };
    markSession("session-1", "epic", "352", "claude-code");

    expect(await run(["stop"])).toEqual({ mission: "stopped", cleared: [] });
    expect((await run(["status", "epic", "352"]))["run"]).not.toBeNull();
  });

  it("clears nothing on a bare stop when the session has no marker", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    expect(await run(["stop"])).toEqual({ mission: "stopped", cleared: [] });
    expect((await run(["status", "epic", "352"]))["run"]).not.toBeNull();
  });

  it("stops one scope's run and keeps another scope's run in the same checkout", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    await run(["start", "initiative", "11"]);

    expect(await run(["stop", "epic", "352"])).toEqual({ mission: "stopped", cleared: [{ scope: "epic", id: "352" }], sweep: emptySweep });
    expect((await run(["status", "epic", "352"]))["run"]).toBeNull();
    expect((await run(["status", "initiative", "11"]))["run"]).not.toBeNull();
  });

  it("reports no run before a start", async () => {
    const { run } = setup();
    expect((await run(["status", "epic", "352"]))["run"]).toBeNull();
  });

  it("settles an item at its current action and head, leaves it out of next, and keeps settled items across a resume", async () => {
    const { run } = setup();
    await run(["start", "epic", "352", "--base", "main"]);
    expect((await run(["status", "epic", "352"]))["next"]).toEqual(["merge", "start"]);

    const settled = await run(["settle", "epic", "352", "353", "--reason", "  merge queued  "]);
    const entry = { ticket: "353", action: "merge", headSha: "a".repeat(40), reason: "merge queued", settledAt: "2026-12-07T10:00:00Z" };
    expect(settled).toEqual({ mission: "settled", scope: "epic", id: "352", settled: entry });
    expect((await run(["status", "epic", "352"]))["next"]).toEqual(["start"]);

    await run(["settle", "epic", "352", "353", "--reason", "merge queued again"]);
    const resumed = await run(["start", "epic", "352", "--resume"]);
    expect(resumed).toMatchObject({ mission: "resumed", goAhead: { baseBranch: "main" }, settled: [{ ...entry, reason: "merge queued again" }] });
  });

  it("refuses to settle an item whose action or head changed since it was attempted", async () => {
    const { run, world } = setup();
    await run(["start", "epic", "352"]);
    const head = "a".repeat(40);

    await expect(run(["settle", "epic", "352", "353", "--reason", "merge queued", "--action", "close", "--head", head])).rejects.toThrow(/now reports merge/);
    await expect(run(["settle", "epic", "352", "353", "--reason", "merge queued", "--action", "merge", "--head", "b".repeat(40)])).rejects.toThrow(/now reports merge/);
    await expect(run(["settle", "epic", "352", "354", "--reason", "parked", "--action", "start", "--head", head])).rejects.toThrow(/no pull request/);
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ settled: [] });

    expect(await run(["settle", "epic", "352", "354", "--reason", "parked", "--action", "start", "--head", "none"])).toMatchObject({ settled: { ticket: "354", headSha: null } });
    world.head = head;
    expect(await run(["settle", "epic", "352", "353", "--reason", "merge queued", "--action", "merge", "--head", head])).toMatchObject({ settled: { action: "merge", headSha: head } });
  });

  it("puts a settled item back in next when its pull request head moves", async () => {
    const { run, world } = setup();
    await run(["start", "epic", "352"]);
    await run(["settle", "epic", "352", "353", "--reason", "remediation did not clear it"]);

    world.head = "b".repeat(40);
    const status = await run(["status", "epic", "352"]);
    expect(status["next"]).toEqual(["merge", "start"]);
    expect(status["run"]).toMatchObject({ settled: [{ ticket: "353", holds: false, reason: "remediation did not clear it" }] });
  });

  it("starts a new go-ahead over a stored one, dropping its settled items", async () => {
    const { run } = setup();
    await run(["start", "epic", "352", "--trust", "reviewer"]);
    await run(["settle", "epic", "352", "354", "--reason", "parked"]);

    await run(["start", "epic", "352"]);
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ goAhead: { trustedLogins: [] }, settled: [] });
  });

  it("holds a run, keeps the first hold on a second one, and reports it in status across a settle", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    const held = { at: "2026-12-07T10:00:00Z", by: "octocat" };

    expect(await run(["hold", "epic", "352", "--by", "octocat"])).toEqual({ mission: "held", scope: "epic", id: "352", held });
    const stored = runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" }) as MissionRun;
    runs.write({ ...stored, held: { at: "2026-12-01T00:00:00Z", by: "octocat" } });
    expect(await run(["hold", "epic", "352", "--by", "someone-else"])).toMatchObject({ held: { at: "2026-12-01T00:00:00Z", by: "octocat" } });

    await run(["settle", "epic", "352", "354", "--reason", "parked"]);
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ held: { at: "2026-12-01T00:00:00Z", by: "octocat" } });
  });

  it("holds without a login, and unholds once", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);

    expect(await run(["hold", "epic", "352"])).toMatchObject({ held: { by: null } });
    expect(await run(["unhold", "epic", "352"])).toEqual({ mission: "unheld", scope: "epic", id: "352" });
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ held: null });
    expect(await run(["unhold", "epic", "352"])).toEqual({ mission: "not held", scope: "epic", id: "352" });
  });

  it("writes a hold again when a concurrent write of the run dropped it", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    const key = { trackerIdentity: tracker, scope: "epic", id: "352" } as const;
    const before = runs.read(key) as MissionRun;
    const write = runs.write.bind(runs);
    vi.spyOn(runs, "write").mockImplementationOnce((next) => {
      write(next);
      write(before);
    });

    await run(["hold", "epic", "352"]);
    expect(runs.read(key)?.held).toMatchObject({ by: null });
  });

  it("fails a hold that every write of the run drops", async () => {
    const { run, runs } = setup();
    await run(["start", "epic", "352"]);
    const write = runs.write.bind(runs);
    vi.spyOn(runs, "write").mockImplementation((next) => write({ ...next, held: null }));

    const attempt = run(["hold", "epic", "352"]);
    await expect(attempt).rejects.toThrow(MissionRunError);
    await expect(attempt).rejects.toThrow("the hold of epic 352 did not persist");
  });

  it("starts a fresh go-ahead unheld", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    await run(["hold", "epic", "352"]);

    await run(["start", "epic", "352"]);
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ held: null });
  });

  it.each(["hold", "unhold"])("refuses to %s a mission with no stored run", async (command) => {
    const { run } = setup();
    await expect(run([command, "epic", "352"])).rejects.toThrow(/no go-ahead is stored for epic 352/);
  });

  it("refuses a --by that is not a login", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    await expect(run(["hold", "epic", "352", "--by", "two words"])).rejects.toThrow(/invalid --by login/);
  });

  it("refuses to resume without a stored go-ahead, or to widen one", async () => {
    const { run } = setup();
    await expect(run(["start", "epic", "352", "--resume"])).rejects.toThrow(/no go-ahead is stored for epic 352/);

    await run(["start", "epic", "352", "--trust", "reviewer"]);
    await expect(run(["start", "epic", "352", "--resume", "--trust", "someone"])).rejects.toThrow(/takes no --trust/);
    await expect(run(["start", "epic", "352", "--resume", "--subset", "353"])).rejects.toThrow(/takes no --trust/);
    await expect(run(["start", "initiative", "352", "--resume"])).rejects.toThrow(/no go-ahead is stored/);
  });

  it("resumes the same mission from another checkout, with its go-ahead and settled items intact", async () => {
    const { run, world } = setup();
    await run(["start", "epic", "352", "--trust", "reviewer", "--base", "main"]);
    await run(["settle", "epic", "352", "354", "--reason", "parked"]);

    const other = temporary("flight-rules-mission-other-");
    execFileSync("git", ["init", "--quiet"], { cwd: other });
    world.cwd = other;

    const resumed = await run(["start", "epic", "352", "--resume"]);
    expect(resumed).toMatchObject({ mission: "resumed", goAhead: { trustedLogins: ["reviewer"], baseBranch: "main" }, settled: [{ ticket: "354", reason: "parked" }] });
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ settled: [{ ticket: "354" }] });
  });

  it("keeps two trackers' missions with the same epic number apart", async () => {
    const { run, world } = setup();
    await run(["start", "epic", "352", "--trust", "reviewer"]);

    world.tracker = "github:acme/other";
    expect((await run(["status", "epic", "352"]))["run"]).toBeNull();
    await expect(run(["start", "epic", "352", "--resume"])).rejects.toThrow(/no go-ahead is stored/);
    await expect(run(["settle", "epic", "352", "353", "--reason", "x"])).rejects.toThrow(/no go-ahead is stored/);

    world.tracker = tracker;
    expect((await run(["status", "epic", "352"]))["run"]).not.toBeNull();
  });

  it("runs start, settle, stop and the lease commands from a directory outside any git checkout", async () => {
    const { run, world } = setup();
    world.cwd = temporary("flight-rules-mission-nogit-");

    expect((await run(["start", "epic", "352", "--trust", "reviewer"]))["mission"]).toBe("started");
    expect(await run(["settle", "epic", "352", "354", "--reason", "parked"])).toMatchObject({ mission: "settled" });
    expect((await run(["start", "epic", "352", "--resume"]))["mission"]).toBe("resumed");
    expect(await run(["lease", "release", "epic", "352"])).toEqual({ action: "released", scope: "epic", id: "352" });
    expect((await run(["lease", "acquire", "epic", "352"]))["action"]).toBe("acquired");
    expect(await run(["stop", "epic", "352"])).toEqual({ mission: "stopped", cleared: [{ scope: "epic", id: "352" }] });
    expect((await run(["status", "epic", "352"]))["run"]).toBeNull();
  });

  it("records --base owner/repo=branch per repository next to a bare base, and keeps a bare --base working", async () => {
    const { run } = setup();

    const perRepository = await run(["start", "epic", "352", "--base", "release", "--base", "Acme/Widgets=develop", "--base", "acme/gadgets=main", "--base", "acme/widgets=feature=x"]);
    expect(perRepository["goAhead"]).toMatchObject({ baseBranch: "release", bases: { "acme/widgets": "feature=x", "acme/gadgets": "main" } });
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ goAhead: { bases: { "acme/widgets": "feature=x" } } });

    const bare = await run(["start", "epic", "353", "--base", "main"]);
    expect(bare["goAhead"]).toMatchObject({ baseBranch: "main", bases: {} });

    const onlyRepositories = await run(["start", "epic", "354", "--base", "acme/widgets=develop"]);
    expect(onlyRepositories["goAhead"]).toMatchObject({ baseBranch: null, bases: { "acme/widgets": "develop" } });
  });

  it("rejects a malformed owner/repo=branch --base instead of treating it as a bare branch", async () => {
    const { run, runs, world } = setup();
    for (const base of ["acme/widgets=", "acme=develop", "=develop"]) {
      const attempt = run(["start", "epic", "352", "--base", base]);
      await expect(attempt).rejects.toThrow(MissionRunError);
      await expect(attempt).rejects.toThrow(/owner\/repo=branch/);
    }
    expect(runs.read({ trackerIdentity: world.tracker, scope: "epic", id: "352" })).toBeUndefined();
  });

  it("rejects a --base repository longer than the standard allows and more repositories than it allows", async () => {
    const { run, runs, world } = setup();
    const repositoryOfLength = (length: number): string => `${"o".repeat(100)}/${"r".repeat(length - 101)}`;
    const tooLong = `${repositoryOfLength(missionRepositoryEntryLength + 1)}=main`;
    await expect(run(["start", "epic", "352", "--base", tooLong])).rejects.toThrow(`the repository is at most ${missionRepositoryEntryLength} characters`);

    const tooMany = Array.from({ length: missionBaseLimit + 1 }, (_, index) => ["--base", `acme/repo-${index}=main`]).flat();
    await expect(run(["start", "epic", "352", ...tooMany])).rejects.toThrow(`give --base for at most ${missionBaseLimit} repositories: got ${missionBaseLimit + 1}`);
    expect(runs.read({ trackerIdentity: world.tracker, scope: "epic", id: "352" })).toBeUndefined();
  });

  it("accepts a --base repository exactly at the standards limit", async () => {
    const { run } = setup();
    const atLimit = `${"o".repeat(100)}/${"r".repeat(missionRepositoryEntryLength - 101)}=main`;
    await expect(run(["start", "epic", "352", "--base", atLimit])).resolves.toBeDefined();
  });

  it("rejects two bare --base values and a --base on --resume", async () => {
    const { run } = setup();
    await expect(run(["start", "epic", "352", "--base", "main", "--base", "develop"])).rejects.toThrow(/at most one --base/);
    await run(["start", "epic", "352"]);
    await expect(run(["start", "epic", "352", "--resume", "--base", "acme/widgets=develop"])).rejects.toThrow(/takes no --trust, --base/);
  });

  it("resolves the checkout from a subdirectory to the same run", async () => {
    const { run, repository, world } = setup();
    await run(["start", "epic", "352", "--base", "main"]);
    const nested = join(repository, "src");
    execFileSync("mkdir", [nested]);
    world.cwd = nested;
    expect(await run(["start", "epic", "352", "--resume"])).toMatchObject({ mission: "resumed", goAhead: { baseBranch: "main" } });
  });

  it("keys runs by the main checkout, so a run is visible and settleable from a linked worktree and vice versa", async () => {
    const { run, repository, world } = setup();
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "root"], { cwd: repository });
    const worktree = join(temporary("flight-rules-mission-wt-"), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", worktree], { cwd: repository });

    await run(["start", "epic", "352", "--base", "main"]);
    world.cwd = worktree;
    expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ goAhead: { baseBranch: "main" } });
    expect(await run(["settle", "epic", "352", "354", "--reason", "parked"])).toMatchObject({ mission: "settled" });

    await run(["start", "initiative", "11"]);
    world.cwd = repository;
    expect((await run(["status", "initiative", "11"]))["run"]).not.toBeNull();
  });

  it("rejects a settle without a reason or for a ticket outside the mission", async () => {
    const { run } = setup();
    await run(["start", "epic", "352"]);
    await expect(run(["settle", "epic", "352", "353"])).rejects.toThrow();
    await expect(run(["settle", "epic", "352", "353", "--reason", "   "])).rejects.toThrow(/--reason must be/);
    await expect(run(["settle", "epic", "352", "999", "--reason", "x"])).rejects.toThrow(/ticket 999 is not listed/);
  });

  it("rejects an invalid subset and an invalid login", async () => {
    const { run } = setup();
    await expect(run(["start", "epic", "352", "--subset", " , "])).rejects.toThrow(/list is empty/);
    await expect(run(["start", "epic", "352", "--trust", "two words"])).rejects.toThrow(/invalid --trust login/);
  });

  it("bounds --subset ticket ids by the standards id limit", async () => {
    const { run } = setup();
    await expect(run(["start", "epic", "352", "--subset", "x".repeat(missionIdLimit + 1)])).rejects.toThrow(/invalid --subset ticket id/);
    const started = await run(["start", "epic", "352", "--trust", "reviewer", "--subset", "x".repeat(missionIdLimit)]);
    expect(started["mission"]).toBe("started");
  });

  it("bounds --trust logins by the standards login length", async () => {
    const { run } = setup();
    await expect(run(["start", "epic", "352", "--trust", "x".repeat(missionTrustedLoginLength + 1)])).rejects.toThrow(/invalid --trust login/);
    const started = await run(["start", "epic", "352", "--trust", "x".repeat(missionTrustedLoginLength)]);
    expect(started["mission"]).toBe("started");
  });

  it("rejects an unknown scope, a missing id and an invalid id", async () => {
    const { run } = setup();
    await expect(run(["start", "sprint", "1"])).rejects.toThrow();
    await expect(run(["start", "epic"])).rejects.toThrow();
    await expect(run(["start", "epic", "a b"])).rejects.toThrow(/Invalid mission id/);
  });

  describe("scope leases", () => {
    it("refuses a second session's start on a held scope, naming the holder's session, harness, host and expiry", async () => {
      const { run, world } = setup();
      const started = await run(["start", "epic", "352"]);
      const lease = started["lease"] as { host: string; expiresAt: string };

      world.env = { CODEX_SESSION_ID: "session-2" };
      const refusal = run(["start", "epic", "352"]);
      await expect(refusal).rejects.toThrow(MissionRunError);
      await expect(refusal).rejects.toThrow(`session session-1 (harness claude-code, host ${lease.host}) until ${lease.expiresAt}`);
      await expect(refusal).rejects.toThrow("flight-rules mission stop epic 352");
    });

    it("lets a second session take a different scope", async () => {
      const { run, world } = setup();
      await run(["start", "epic", "352"]);

      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["start", "epic", "353"]))["mission"]).toBe("started");
    });

    it("lets the holding session start again and resume a scope it holds", async () => {
      const { run } = setup();
      await run(["start", "epic", "352", "--base", "main"]);

      expect((await run(["start", "epic", "352"]))["mission"]).toBe("started");
      expect((await run(["start", "epic", "352", "--resume"]))["mission"]).toBe("resumed");
    });

    it("lets another session take over once the lease has expired, and resume with the stored go-ahead", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
      const { run, world } = setup();
      await run(["start", "epic", "352"]);

      vi.setSystemTime(new Date("2026-12-07T10:11:00Z"));
      world.env = { CODEX_SESSION_ID: "session-2" };
      const resumed = await run(["start", "epic", "352", "--resume"]);
      expect(resumed["lease"]).toEqual(expect.objectContaining({ sessionId: "session-2", harness: "codex" }));
    });

    it("keeps the holder's lease while the resumer is refused, without changing the stored run", async () => {
      const { run, world } = setup();
      await run(["start", "epic", "352", "--base", "main"]);

      world.env = { CODEX_SESSION_ID: "session-2" };
      await expect(run(["start", "epic", "352", "--base", "other"])).rejects.toThrow(MissionRunError);
      await expect(run(["start", "epic", "352", "--resume"])).rejects.toThrow(MissionRunError);

      world.env = { CLAUDE_CODE_SESSION_ID: "session-1" };
      const status = await run(["status", "epic", "352"]);
      expect(status["run"]).toEqual(expect.objectContaining({ goAhead: expect.objectContaining({ baseBranch: "main" }) }));
    });

    it("releases the lease on a scoped stop by the holder, but not on one by another session", async () => {
      const { run, world } = setup();
      await run(["start", "epic", "352"]);

      world.env = { CODEX_SESSION_ID: "session-2" };
      await run(["stop", "epic", "352"]);
      await expect(run(["start", "epic", "352"])).rejects.toThrow(MissionRunError);

      world.env = { CLAUDE_CODE_SESSION_ID: "session-1" };
      await run(["stop", "epic", "352"]);
      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["start", "epic", "352"]))["mission"]).toBe("started");
    });

    it("releases a --session lease on a stop given the same --session, and leaves it held without the flag", async () => {
      const { run, world } = setup();
      world.env = {};
      await run(["start", "epic", "352", "--session", "session-9"]);

      await run(["stop", "epic", "352"]);
      world.env = { CODEX_SESSION_ID: "session-2" };
      await expect(run(["start", "epic", "352"])).rejects.toThrow(MissionRunError);

      world.env = {};
      await run(["stop", "epic", "352", "--session", "session-9"]);
      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["start", "epic", "352"]))["mission"]).toBe("started");
    });

    it("releases the lease on a bare stop by the session that owns the run", async () => {
      const { run, world, markSession } = setup();
      await run(["start", "epic", "352"]);
      markSession("session-1", "epic", "352");
      await run(["stop"]);

      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["start", "epic", "352"]))["mission"]).toBe("started");
    });

    it("sweeps the stopped mission's worktrees before returning and reports the sweep", async () => {
      const { run, repository } = setup();
      const git = (...args: string[]): string =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd: repository, encoding: "utf8" }).trim();
      const origin = temporary("flight-rules-mission-origin-");
      execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
      git("checkout", "-q", "-b", "main");
      git("commit", "-q", "--allow-empty", "-m", "root");
      git("remote", "add", "origin", origin);
      git("push", "-q", "origin", "main");
      const path = join(repository, ".claude", "worktrees", "T-1");
      await new NodeGitExecutor({ cwd: repository }).worktreeAdd(path, "feat/T-1-x", "origin/main");
      new GitDirWorktreeRegistry({ cwd: repository }).record({
        ticket: "T-1",
        path,
        branch: "feat/T-1-x",
        base: "main",
        createdAt: "2026-12-01T00:00:00.000Z",
        missionScope: "epic",
        missionId: "352",
      });
      await run(["start", "epic", "352"]);

      const stopped = await run(["stop", "epic", "352"]);

      expect(stopped["sweep"]).toEqual({ removed: [{ ticket: "T-1", path, branch: "feat/T-1-x" }], parked: [], kept: [], skipped: [] });
      expect(existsSync(path)).toBe(false);
    });

    it("sweeps every recorded repository and reports an error per repository without stopping at the first", async () => {
      const { run, runs } = setup();
      const second = temporary("flight-rules-mission-second-");
      execFileSync("git", ["init", "-q", "-b", "main", second]);
      const missing = join(temporary("flight-rules-mission-gone-"), "gone");
      const git = (cwd: string, ...args: string[]): string =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
      const origin = temporary("flight-rules-mission-origin-");
      execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
      git(second, "commit", "-q", "--allow-empty", "-m", "root");
      git(second, "remote", "add", "origin", origin);
      git(second, "push", "-q", "origin", "main");
      const path = join(second, ".claude", "worktrees", "T-2");
      await new NodeGitExecutor({ cwd: second }).worktreeAdd(path, "feat/T-2-x", "origin/main");
      new GitDirWorktreeRegistry({ cwd: second }).record({ ticket: "T-2", path, branch: "feat/T-2-x", base: "main", createdAt: "2026-12-01T00:00:00.000Z", missionScope: "epic", missionId: "352" });
      await run(["start", "epic", "352"]);
      const started = runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" });
      if (started === undefined) throw new Error("run missing");
      runs.write({
        ...started,
        repositories: [
          { repository: "acme/gone", mainCheckout: missing },
          { repository: "acme/second", mainCheckout: second },
        ],
      });

      const stopped = await run(["stop", "epic", "352"]);

      const sweeps = stopped["sweeps"] as Record<string, unknown>[];
      expect(sweeps.map((entry) => entry["repository"])).toEqual(["acme/gone", "acme/second", undefined]);
      expect(sweeps[2]).not.toHaveProperty("repository");
      expect(sweeps[2]).toHaveProperty("mainCheckout");
      expect(sweeps[0]).toHaveProperty("sweepError");
      expect(sweeps[1]?.["sweep"]).toEqual({ removed: [{ ticket: "T-2", path, branch: "feat/T-2-x" }], parked: [], kept: [], skipped: [] });
      expect(existsSync(path)).toBe(false);
    });

    it("sweeps the launch root and the checkouts on the marker and the run, each once, when stopping without arguments", async () => {
      const { run, runs, markers, markSession, repository } = setup();
      const second = temporary("flight-rules-mission-second-");
      const third = temporary("flight-rules-mission-third-");
      for (const directory of [second, third]) execFileSync("git", ["init", "-q", "-b", "main", directory]);
      const git = (cwd: string, ...args: string[]): string =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
      const origin = temporary("flight-rules-mission-origin-");
      execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
      git(second, "commit", "-q", "--allow-empty", "-m", "root");
      git(second, "remote", "add", "origin", origin);
      git(second, "push", "-q", "origin", "main");
      const path = join(second, ".claude", "worktrees", "T-2");
      await new NodeGitExecutor({ cwd: second }).worktreeAdd(path, "feat/T-2-x", "origin/main");
      new GitDirWorktreeRegistry({ cwd: second }).record({ ticket: "T-2", path, branch: "feat/T-2-x", base: "main", createdAt: "2026-12-01T00:00:00.000Z", missionScope: "epic", missionId: "352" });
      await run(["start", "epic", "352"]);
      const started = runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" });
      if (started === undefined) throw new Error("run missing");
      runs.write({
        ...started,
        repositories: [
          { repository: "acme/second", mainCheckout: second },
          { repository: "acme/third", mainCheckout: third },
        ],
      });
      markSession("session-1", "epic", "352");
      const marker = markers.read("claude-code", "session-1");
      if (marker === undefined) throw new Error("marker missing");
      markers.write({ ...marker, repositories: [{ repository: "acme/second", mainCheckout: second }] });

      const stopped = await run(["stop"]);

      const sweeps = stopped["sweeps"] as Record<string, unknown>[];
      expect(sweeps.map((entry) => entry["mainCheckout"])).toEqual([second, third, new GitRepositoryRootFinder().findMain(repository)]);
      expect(sweeps[0]?.["sweep"]).toEqual({ removed: [{ ticket: "T-2", path, branch: "feat/T-2-x" }], parked: [], kept: [], skipped: [] });
      expect(existsSync(path)).toBe(false);
    });

    it("keeps the repositories recorded on the run when a new go-ahead replaces it", async () => {
      const { run, runs } = setup();
      await run(["start", "epic", "352"]);
      const started = runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" });
      if (started === undefined) throw new Error("run missing");
      const repositories = [{ repository: "acme/second", mainCheckout: "/somewhere/second" }];
      runs.write({ ...started, repositories });

      await run(["start", "epic", "352", "--base", "release"]);

      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toMatchObject({ repositories, goAhead: { baseBranch: "release" } });
    });

    it("refuses start and resume without a session id, taking no lease and writing no run", async () => {
      const { run, runs, world } = setup();
      await run(["start", "epic", "352", "--base", "main"]);
      world.env = {};

      await expect(run(["start", "epic", "353"])).rejects.toThrow(missingSessionIdMessage);
      await expect(run(["start", "epic", "352", "--resume"])).rejects.toThrow(missingSessionIdMessage);
      await expect(run(["start", "epic", "353"])).rejects.toBeInstanceOf(MissionRunError);
      await expect(run(["start", "epic", "353", "--session", " "])).rejects.toBeInstanceOf(MissionRunError);
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "353" })).toBeUndefined();
      world.env = { CLAUDE_CODE_SESSION_ID: "session-2" };
      await expect(run(["start", "epic", "353"])).resolves.toEqual(expect.objectContaining({ mission: "started" }));
    });

    it("takes the session from --session ahead of the environment", async () => {
      const { run } = setup();

      const started = await run(["start", "epic", "352", "--session", "session-9"]);
      expect(started["lease"]).toEqual(expect.objectContaining({ sessionId: "session-9" }));
      expect(started["leaseNote"]).toBeUndefined();
      const resumed = await run(["start", "epic", "352", "--resume", "--session", "session-9"]);
      expect(resumed["lease"]).toEqual(expect.objectContaining({ sessionId: "session-9" }));
    });
  });

  describe("a mission in flight from before missions were keyed by tracker", () => {
    const storeEarlierState = (repository: string, runs: MissionRunStore): { runFile: string; leaseFile: string; leases: RepositoryLeaseStore } => {
      const root = new GitRepositoryRootFinder().findMain(repository) ?? "";
      const digest = (parts: string[]): string => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
      mkdirSync(runs.folder(), { recursive: true });
      const runFile = join(runs.folder(), `${digest([root, "epic", "352"])}.json`);
      const goAhead = { givenAt: "2026-12-07T09:00:00Z", trustedLogins: ["reviewer"], baseBranch: "release", subset: ["353"] };
      writeFileSync(runFile, JSON.stringify({ v: 1, repositoryRoot: root, scope: "epic", id: "352", goAhead, settled: [] }));

      const leases = new RepositoryLeaseStore();
      const holder = new SessionLeaseHolders().forSession("claude-code", "session-1");
      leases.acquire(repository, { kind: "scope", scope: "epic", id: "352" }, holder, 600_000);
      const folder = join(repository, ".git", "flight-rules", "leases");
      return { runFile, leaseFile: join(folder, `scope-${digest(["epic", "352"])}.json`), leases };
    };

    it("adopts the stored run and keeps its bare base, moving the lease to the flight-rules home when the holder resumes", async () => {
      const { run, runs, repository, state } = setup();
      const { runFile, leaseFile } = storeEarlierState(repository, runs);

      const resumed = await run(["start", "epic", "352", "--resume"]);

      expect(resumed).toMatchObject({ mission: "resumed", goAhead: { baseBranch: "release", bases: {}, subset: ["353"] } });
      expect(existsSync(runFile)).toBe(false);
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toMatchObject({ v: 2, goAhead: { baseBranch: "release" } });
      expect(existsSync(leaseFile)).toBe(false);
      expect(readdirSync(join(state, "leases")).filter((name) => name.startsWith("scope-") && name.endsWith(".json"))).toHaveLength(1);
    });

    it("refuses another session while the earlier lease is live, and stop releases it", async () => {
      const { run, runs, repository, world } = setup();
      const { leaseFile } = storeEarlierState(repository, runs);

      world.env = { CODEX_SESSION_ID: "session-2" };
      await expect(run(["start", "epic", "352"])).rejects.toThrow(MissionRunError);
      expect(existsSync(leaseFile)).toBe(true);

      world.env = { CLAUDE_CODE_SESSION_ID: "session-1" };
      expect(await run(["stop", "epic", "352"])).toMatchObject({ mission: "stopped", cleared: [{ scope: "epic", id: "352" }] });
      expect(existsSync(leaseFile)).toBe(false);
      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["start", "epic", "352"]))["mission"]).toBe("started");
    });

    it("adopts the run when the command runs outside a checkout, by scanning", async () => {
      const { run, runs, repository, world } = setup();
      const { runFile } = storeEarlierState(repository, runs);
      world.cwd = temporary("flight-rules-mission-nogit-");

      expect((await run(["status", "epic", "352"]))["run"]).toMatchObject({ goAhead: { baseBranch: "release" } });
      expect(existsSync(runFile)).toBe(false);
    });

    it("names the checkouts when the same scope was started in two of them", async () => {
      const { run, runs, repository, world } = setup();
      storeEarlierState(repository, runs);
      const other = temporary("flight-rules-mission-other-");
      execFileSync("git", ["init", "--quiet"], { cwd: other });
      storeEarlierState(other, runs);
      world.cwd = temporary("flight-rules-mission-nogit-");

      await expect(run(["start", "epic", "352", "--resume"])).rejects.toThrow(new RegExp(`${repository}|${other}`));
      await expect(run(["start", "epic", "352", "--resume"])).rejects.toThrow(MissionRunError);
    });
  });

  it("still clears the run and the marker's mission when no-argument stop meets two earlier runs for the scope", async () => {
    const { run, runs, markers, world } = setup();
    const digest = (parts: string[]): string => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
    mkdirSync(runs.folder(), { recursive: true });
    const goAhead = { givenAt: "2026-12-07T09:00:00Z", trustedLogins: [], baseBranch: "main", subset: null };
    for (const root of ["/legacy-a", "/legacy-b"]) {
      writeFileSync(join(runs.folder(), `${digest([root, "epic", "352"])}.json`), JSON.stringify({ v: 1, repositoryRoot: root, scope: "epic", id: "352", goAhead, settled: [] }));
    }
    world.cwd = temporary("flight-rules-mission-nogit-");
    markers.write({ v: 1, harness: "claude-code", sessionId: "session-1", scope: "epic", id: "352", launchDir: world.cwd, trackerIdentity: tracker, startedAt: "2026-12-07T10:00:00Z", consecutiveBlocks: 0, lastFingerprint: null });

    expect(await run(["stop"])).toEqual({ mission: "stopped", cleared: [{ scope: "epic", id: "352" }] });
  });

  describe("mission lease", () => {
    it("acquires the scope lease without writing a run or a marker, and the holder can acquire again", async () => {
      const { run, runs, world } = setup();

      const acquired = await run(["lease", "acquire", "epic", "352"]);
      expect(acquired).toMatchObject({ action: "acquired", scope: "epic", id: "352", lease: { sessionId: "session-1", harness: "claude-code" } });
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeUndefined();
      expect((await run(["lease", "acquire", "epic", "352"]))["action"]).toBe("acquired");

      world.env = { CODEX_SESSION_ID: "session-2" };
      await expect(run(["start", "epic", "352"])).rejects.toThrow(MissionRunError);
    });

    it("refuses while another live session holds it, naming the holder", async () => {
      const { run, world } = setup();
      const held = await run(["lease", "acquire", "epic", "352"]);

      world.env = { CODEX_SESSION_ID: "session-2" };
      await expect(run(["lease", "acquire", "epic", "352"])).rejects.toThrow(`session session-1 (harness claude-code, host ${(held["lease"] as { host: string }).host})`);
    });

    it("refuses without a session id and leaves no lease behind", async () => {
      const { run, world } = setup();
      world.env = {};
      await expect(run(["lease", "acquire", "epic", "352"])).rejects.toThrow(missingSessionIdMessage);

      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["lease", "acquire", "epic", "352"]))["action"]).toBe("acquired");
    });

    it("refuses to release without a session id and leaves the lease file unchanged", async () => {
      const { run, world, state } = setup();
      await run(["lease", "acquire", "epic", "352"]);
      const file = join(state, "leases", readdirSync(join(state, "leases")).find((name) => name.startsWith("scope-") && name.endsWith(".json")) ?? "");
      const before = readFileSync(file, "utf8");

      world.env = {};
      await expect(run(["lease", "release", "epic", "352"])).rejects.toThrow(MissionRunError);
      await expect(run(["lease", "release", "epic", "352"])).rejects.toThrow(missingSessionIdMessage);

      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toBe(before);
    });

    it("takes the holder from --session ahead of the environment, so a lease taken with it is released with it", async () => {
      const { run, world } = setup();
      world.env = {};

      const acquired = await run(["lease", "acquire", "epic", "352", "--session", "session-9"]);
      expect(acquired).toMatchObject({ action: "acquired", lease: { sessionId: "session-9" } });
      await expect(run(["lease", "release", "epic", "352"])).rejects.toThrow(missingSessionIdMessage);

      world.env = { CODEX_SESSION_ID: "session-2" };
      expect(await run(["lease", "release", "epic", "352"])).toEqual({ action: "not held", scope: "epic", id: "352" });
      expect(await run(["lease", "release", "epic", "352", "--session", "session-9"])).toEqual({ action: "released", scope: "epic", id: "352" });
      expect((await run(["lease", "acquire", "epic", "352"]))["action"]).toBe("acquired");
    });

    it("releases only a lease this session holds and says what it did", async () => {
      const { run, world } = setup();
      await run(["lease", "acquire", "epic", "352"]);

      world.env = { CODEX_SESSION_ID: "session-2" };
      expect(await run(["lease", "release", "epic", "352"])).toEqual({ action: "not held", scope: "epic", id: "352" });
      await expect(run(["lease", "acquire", "epic", "352"])).rejects.toThrow(MissionRunError);

      world.env = { CLAUDE_CODE_SESSION_ID: "session-1" };
      expect(await run(["lease", "release", "epic", "352"])).toEqual({ action: "released", scope: "epic", id: "352" });
      world.env = { CODEX_SESSION_ID: "session-2" };
      expect((await run(["lease", "acquire", "epic", "352"]))["action"]).toBe("acquired");
    });
  });

  describe("mission question", () => {
    const entry = (overrides: Record<string, unknown> = {}) => ({
      questionId: "q-1",
      route: "tools",
      ticket: "353",
      asks: "Which cache?",
      sessionId: "session-1",
      askedAt: "2026-12-07T10:00:00Z",
      ...overrides,
    });
    const add = (run: (args: string[]) => Promise<Record<string, unknown>>, questionId = "q-1", extra: string[] = ["--ticket", "353"]) =>
      run(["question", "add", "epic", "352", questionId, "--route", "tools", "--asks", "Which cache?", ...extra]);
    const listed = async (run: (args: string[]) => Promise<Record<string, unknown>>) => (await run(["question", "list", "epic", "352"]))["questions"];

    it("records a question and prints it", async () => {
      const { run } = setup();
      expect(await add(run)).toEqual({ question: "recorded", scope: "epic", id: "352", entry: entry() });
    });

    it("lists the recorded questions with the mission", async () => {
      const { run } = setup();
      await add(run);
      expect(await run(["question", "list", "epic", "352"])).toEqual({ questions: [entry()], scope: "epic", id: "352" });
    });

    it("lists nothing for a mission with no questions", async () => {
      const { run } = setup();
      expect(await listed(run)).toEqual([]);
    });

    it("works when no run is stored", async () => {
      const { run, runs } = setup();
      await add(run);
      expect(runs.read({ trackerIdentity: tracker, scope: "epic", id: "352" })).toBeUndefined();
    });

    it("records a question about the whole mission with a null ticket", async () => {
      const { run } = setup();
      await add(run, "q-1", []);
      expect(((await listed(run)) as { ticket: string | null }[])[0]?.ticket).toBeNull();
    });

    it("records the session id from the environment", async () => {
      const { run } = setup();
      await add(run);
      expect(((await listed(run)) as { sessionId: string }[])[0]?.sessionId).toBe("session-1");
    });

    it("records the session id given with --session ahead of the environment", async () => {
      const { run } = setup();
      await add(run, "q-1", ["--session", "session-9"]);
      expect(((await listed(run)) as { sessionId: string }[])[0]?.sessionId).toBe("session-9");
    });

    it("records a null session id when the host gives none", async () => {
      const { run, world } = setup();
      world.env = {};
      await add(run);
      expect(((await listed(run)) as { sessionId: string | null }[])[0]?.sessionId).toBeNull();
    });

    it("records the time in UTC without milliseconds", async () => {
      const { run } = setup();
      await add(run);
      expect(((await listed(run)) as { askedAt: string }[])[0]?.askedAt).toBe("2026-12-07T10:00:00Z");
    });

    it("replaces the entry when the same id is added again", async () => {
      const { run } = setup();
      await add(run);
      await run(["question", "add", "epic", "352", "q-1", "--route", "commands", "--asks", "Changed", "--ticket", "354"]);
      expect(await listed(run)).toEqual([entry({ route: "commands", asks: "Changed", ticket: "354" })]);
    });

    it("keeps the questions of another mission out of the list", async () => {
      const { run } = setup();
      await add(run);
      expect((await run(["question", "list", "initiative", "352"]))["questions"]).toEqual([]);
    });

    it("closes a question and prints it", async () => {
      const { run } = setup();
      await add(run);
      expect(await run(["question", "close", "epic", "352", "q-1"])).toEqual({ question: "closed", scope: "epic", id: "352", entry: entry() });
    });

    it("leaves an empty list after the last question is closed", async () => {
      const { run } = setup();
      await add(run);
      await run(["question", "close", "epic", "352", "q-1"]);
      expect(await listed(run)).toEqual([]);
    });

    it("fails to close an id that is not recorded", async () => {
      const { run } = setup();
      await add(run);
      await expect(run(["question", "close", "epic", "352", "other"])).rejects.toThrow(/no open question other/);
    });

    it("keeps the questions across mission start", async () => {
      const { run } = setup();
      await add(run);
      await run(["start", "epic", "352"]);
      expect(await listed(run)).toEqual([entry()]);
    });

    it("keeps the questions across mission stop", async () => {
      const { run } = setup();
      await run(["start", "epic", "352"]);
      await add(run);
      await run(["stop", "epic", "352"]);
      expect(await listed(run)).toEqual([entry()]);
    });

    it("fails with the file name when the stored file is corrupt", async () => {
      const { run, questions } = setup();
      await add(run);
      const [name] = readdirSync(questions.folder());
      const file = join(questions.folder(), name ?? "");
      writeFileSync(file, "{broken");
      await expect(listed(run)).rejects.toThrow(file);
    });

    it("refuses a question text over 500 characters", async () => {
      const { run } = setup();
      await expect(run(["question", "add", "epic", "352", "q-1", "--route", "tools", "--asks", "x".repeat(501)])).rejects.toThrow(/invalid question/);
    });

    it("refuses an empty question text", async () => {
      const { run } = setup();
      await expect(run(["question", "add", "epic", "352", "q-1", "--route", "tools", "--asks", "  "])).rejects.toThrow(/invalid question/);
    });

    it("refuses a ticket with whitespace in it", async () => {
      const { run } = setup();
      await expect(add(run, "q-1", ["--ticket", "353 354"])).rejects.toThrow(/invalid question/);
    });

    it("refuses a route that is neither tools nor commands", async () => {
      const { run } = setup();
      await expect(run(["question", "add", "epic", "352", "q-1", "--route", "host", "--asks", "x"])).rejects.toThrow();
    });
  });
});
