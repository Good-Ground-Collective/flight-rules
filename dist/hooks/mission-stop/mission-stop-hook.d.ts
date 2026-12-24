import { z } from "zod";
import type { MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";
import { MissionRunStore } from "../../tasks/mission-run/mission-run-store.js";
import { RepositoryLeaseStore } from "../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../git/repository-lease/session-lease-holders.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { MissionScope } from "../mission-marker/mission-marker.schema.js";
export type StartSweepFunction = (scope: MissionScope, id: string, repositoryRoot: string) => void;
export type MissionStatusFunction = (scope: MissionScope, id: string, cwd: string) => Promise<MissionSnapshot>;
declare const MissionStopHookPropsSchema: z.ZodObject<{
    markers: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    leases: z.ZodDefault<z.ZodInstanceOf<RepositoryLeaseStore>>;
    holders: z.ZodDefault<z.ZodInstanceOf<SessionLeaseHolders>>;
    status: z.ZodCustom<MissionStatusFunction, MissionStatusFunction>;
    startSweep: z.ZodDefault<z.ZodCustom<StartSweepFunction, StartSweepFunction>>;
    trackerIdentity: z.ZodDefault<z.ZodCustom<(launchDir: string) => string | undefined, (launchDir: string) => string | undefined>>;
    deadlineMs: z.ZodDefault<z.ZodNumber>;
    maxConsecutiveBlocks: z.ZodDefault<z.ZodNumber>;
    listedItemLimit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export type MissionStopHookProps = z.input<typeof MissionStopHookPropsSchema>;
export interface MissionStopBlock {
    decision: "block";
    reason: string;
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
export declare class MissionStopHook {
    private readonly nextItemSelector;
    private readonly markers;
    private readonly runs;
    private readonly leases;
    private readonly holders;
    private readonly status;
    private readonly startSweep;
    private readonly trackerIdentity;
    private readonly deadlineMs;
    private readonly maxConsecutiveBlocks;
    private readonly listedItemLimit;
    constructor(props: MissionStopHookProps);
    handle(harness: SubagentHarness, payload: unknown): Promise<MissionStopBlock | undefined>;
    private decide;
    /** Read from the stored run, because the status the hook computes carries no run. */
    private isHeld;
    private resetGuard;
    private statusWithinDeadline;
    private nextItems;
    private fingerprint;
    private reason;
}
export {};
