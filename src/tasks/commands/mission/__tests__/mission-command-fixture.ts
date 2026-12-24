import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import { z } from "zod";
import { createMissionCommand } from "../command.js";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../../../../operations/operation-registry.js";
import { MissionMarkerStore } from "../../../../hooks/mission-marker/mission-marker-store.js";
import { FlightRulesHome } from "../../../../shared/flight-rules-home/flight-rules-home.js";
import { RepositoryLeaseStore } from "../../../../git/repository-lease/repository-lease-store.js";
import { MissionRunStore } from "../../../mission-run/mission-run-store.js";
import { MissionQuestionStore } from "../../../mission-question/mission-question-store.js";
import { GitRepositoryRootFinder } from "../../../../hooks/mission-marker/repository-root-finder.js";
import { MissionClassifier, type MissionClassifierInput, type MissionPullRequest, type MissionTicket } from "../../../mission-status/mission-classifier.js";
import { missionSnapshotSchema, type MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";

const unused = (): never => {
  throw new Error("not used by these commands");
};

export const tracker = "github:acme/widgets";

const directories: string[] = [];
export const temporary = (prefix: string): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  directories.push(directory);
  return directory;
};

export const removeTemporaryDirectories = (): void => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
};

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
export const setup = () => {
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
