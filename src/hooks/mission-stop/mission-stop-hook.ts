import { createHash } from "node:crypto";
import { z } from "zod";
import type { MissionItem, MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";
import { MissionNextItemSelector } from "../../tasks/mission-status/mission-next-items.js";
import { MissionRunStore } from "../../tasks/mission-run/mission-run-store.js";
import { MissionSweepTargets } from "../../tasks/mission-run/mission-sweep-targets.js";
import { RepositoryLeaseStore } from "../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../git/repository-lease/session-lease-holders.js";
import { LaunchTrackerIdentity } from "../mission-marker/launch-tracker-identity.js";
import { DetachedWorktreeSweepStarter } from "./detached-worktree-sweep-starter.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { MissionMarker, MissionScope } from "../mission-marker/mission-marker.schema.js";

const StopPayloadSchema = z.looseObject({
  session_id: z.string().min(1),
  hook_event_name: z.literal("Stop"),
  agent_id: z.string().optional(),
});

export type StartSweepFunction = (scope: MissionScope, id: string, repositoryRoot: string) => void;

export type MissionStatusFunction = (scope: MissionScope, id: string, cwd: string) => Promise<MissionSnapshot>;

const MissionStopHookPropsSchema = z.object({
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore({ trackerIdentity: (repositoryRoot: string) => new LaunchTrackerIdentity().resolve(repositoryRoot) })),
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  holders: z.instanceof(SessionLeaseHolders).default(() => new SessionLeaseHolders()),
  status: z.custom<MissionStatusFunction>((value) => typeof value === "function"),
  startSweep: z
    .custom<StartSweepFunction>((value) => typeof value === "function")
    .default(() => (scope: MissionScope, id: string, repositoryRoot: string): void => new DetachedWorktreeSweepStarter().start(scope, id, repositoryRoot)),
  trackerIdentity: z
    .custom<(launchDir: string) => string | undefined>((value) => typeof value === "function")
    .default(() => (launchDir: string) => new LaunchTrackerIdentity().resolve(launchDir)),
  deadlineMs: z.number().int().positive().default(20_000),
  maxConsecutiveBlocks: z.number().int().positive().default(3),
  listedItemLimit: z.number().int().positive().default(5),
});
export type MissionStopHookProps = z.input<typeof MissionStopHookPropsSchema>;

export interface MissionStopBlock {
  decision: "block";
  reason: string;
}

class MissionStatusDeadlineError extends Error {
  override name = "MissionStatusDeadlineError";
}

/**
 * Stop handler for sessions running a mission. A session without a marker is
 * allowed to stop before any status is computed, and one whose unfinished run is
 * held is allowed to stop with its marker, run and lease kept. Otherwise the stop is
 * blocked while mission status names work an agent can move: items are listed
 * in the order mergeable, in-flight (remediate or close), then startable, and
 * within a bucket as the status reports them, leaving out settled items and
 * tickets outside the go-ahead's subset, as `next` does. A guard allows the stop after
 * the same next-items blocked it several times in a row, so an item that
 * cannot actually move never traps the session. Any failure allows the stop. A complete mission also releases the
 * scope lease the session holds, then starts a detached sweep of the mission's
 * worktrees in each repository the mission recorded and in the one it was launched
 * from, when it was launched from one.
 * Config and tracker are resolved from the marker's launch directory, falling back
 * to its repository root for a marker written before missions could start anywhere.
 */
export class MissionStopHook {
  private readonly nextItemSelector = new MissionNextItemSelector();
  private readonly markers: MissionMarkerStore;
  private readonly runs: MissionRunStore;
  private readonly leases: RepositoryLeaseStore;
  private readonly holders: SessionLeaseHolders;
  private readonly status: MissionStatusFunction;
  private readonly startSweep: StartSweepFunction;
  private readonly trackerIdentity: (launchDir: string) => string | undefined;
  private readonly deadlineMs: number;
  private readonly maxConsecutiveBlocks: number;
  private readonly listedItemLimit: number;

  constructor(props: MissionStopHookProps) {
    const parsed = MissionStopHookPropsSchema.parse(props);
    this.markers = parsed.markers;
    this.runs = parsed.runs;
    this.leases = parsed.leases;
    this.holders = parsed.holders;
    this.status = parsed.status;
    this.startSweep = parsed.startSweep;
    this.trackerIdentity = parsed.trackerIdentity;
    this.deadlineMs = parsed.deadlineMs;
    this.maxConsecutiveBlocks = parsed.maxConsecutiveBlocks;
    this.listedItemLimit = parsed.listedItemLimit;
  }

  async handle(harness: SubagentHarness, payload: unknown): Promise<MissionStopBlock | undefined> {
    try {
      return await this.decide(harness, payload);
    } catch {
      return undefined;
    }
  }

  private async decide(harness: SubagentHarness, payload: unknown): Promise<MissionStopBlock | undefined> {
    const parsed = StopPayloadSchema.safeParse(payload);
    if (!parsed.success || parsed.data.agent_id !== undefined) return undefined;

    const sessionId = parsed.data.session_id;
    const marker = this.markers.read(harness, sessionId);
    if (marker === undefined) return undefined;

    const launchDir = marker.launchDir ?? marker.repositoryRoot;
    if (launchDir === undefined) return undefined;

    const status = await this.statusWithinDeadline(marker, launchDir);
    if (status.complete) {
      const trackerIdentity = marker.trackerIdentity ?? this.trackerIdentity(launchDir);
      const runRepositories =
        trackerIdentity === undefined ? undefined : this.runs.adoptIfUnambiguous({ trackerIdentity, scope: marker.scope, id: marker.id }, marker.repositoryRoot)?.repositories;
      if (trackerIdentity !== undefined) {
        this.runs.remove(
          { trackerIdentity, scope: marker.scope, id: marker.id },
          marker.repositoryRoot,
        );
        this.leases.release(
          marker.repositoryRoot ?? launchDir,
          { kind: "scope", trackerIdentity, scope: marker.scope, id: marker.id },
          this.holders.forSession(harness, sessionId),
        );
      }
      this.markers.remove(harness, sessionId);
      for (const target of MissionSweepTargets.of(marker.repositoryRoot, marker.repositories, runRepositories)) this.startSweep(marker.scope, marker.id, target.mainCheckout);
      return undefined;
    }

    if (this.isHeld(marker, launchDir)) {
      this.resetGuard(harness, marker);
      return undefined;
    }

    const items = this.nextItems(status);
    if (items.length === 0) {
      this.resetGuard(harness, marker);
      return undefined;
    }

    const fingerprint = this.fingerprint(items);
    const blocks = fingerprint === marker.lastFingerprint ? marker.consecutiveBlocks : 0;
    if (blocks >= this.maxConsecutiveBlocks) {
      this.markers.update(harness, sessionId, { consecutiveBlocks: 0, lastFingerprint: fingerprint });
      return undefined;
    }

    this.markers.update(harness, sessionId, { consecutiveBlocks: blocks + 1, lastFingerprint: fingerprint });
    return { decision: "block", reason: this.reason(marker, items) };
  }

  /** Read from the stored run, because the status the hook computes carries no run. */
  private isHeld(marker: MissionMarker, launchDir: string): boolean {
    const trackerIdentity = marker.trackerIdentity ?? this.trackerIdentity(launchDir);
    if (trackerIdentity === undefined) return false;
    return Boolean(this.runs.readIfUnambiguous({ trackerIdentity, scope: marker.scope, id: marker.id }, marker.repositoryRoot)?.held);
  }

  private resetGuard(harness: SubagentHarness, marker: MissionMarker): void {
    if (marker.consecutiveBlocks === 0 && marker.lastFingerprint === null) return;
    this.markers.update(harness, marker.sessionId, { consecutiveBlocks: 0, lastFingerprint: null });
  }

  private async statusWithinDeadline(marker: MissionMarker, launchDir: string): Promise<MissionSnapshot> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new MissionStatusDeadlineError(`mission status exceeded ${this.deadlineMs} ms`)), this.deadlineMs);
    });
    try {
      return await Promise.race([this.status(marker.scope, marker.id, launchDir), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  private nextItems(status: MissionSnapshot): MissionItem[] {
    return this.nextItemSelector.select(status);
  }

  private fingerprint(items: MissionItem[]): string {
    const lines = items.map((item) => `${item.ticket.id} ${item.action}`);
    return createHash("sha256").update(lines.join("\n")).digest("hex");
  }

  private reason(marker: MissionMarker, items: MissionItem[]): string {
    const listed = items.slice(0, this.listedItemLimit).map((item) => `#${item.ticket.id} ${item.action}`);
    const more = items.length - listed.length;
    const header = `Mission ${marker.scope} ${marker.id} still has work an agent can move.`;
    const lines = listed.join("\n");
    const tail = more > 0 ? `\nand ${more} more; run \`flight-rules mission status ${marker.scope} ${marker.id}\` for the rest.` : "";
    return `${header} Run these before stopping:\n${lines}${tail}`;
  }
}
