import { z } from "zod";
import type { MissionStatus } from "../../tasks/mission-status/mission-status.schema.js";
import { MissionRunStore } from "../../tasks/mission-run/mission-run-store.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { MissionScope } from "../mission-marker/mission-marker.schema.js";
export type MissionStatusFunction = (scope: MissionScope, id: string, cwd: string) => Promise<MissionStatus>;
declare const MissionStopHookPropsSchema: z.ZodObject<{
    markers: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    runs: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    status: z.ZodCustom<MissionStatusFunction, MissionStatusFunction>;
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
 * allowed to stop before any status is computed. With one, the stop is
 * blocked while mission status names work an agent can move: items are listed
 * in the order mergeable, in-flight (remediate or close), then startable, and
 * within a bucket as the status reports them, leaving out settled items and
 * tickets outside the go-ahead's subset, as `next` does. A guard allows the stop after
 * the same next-items blocked it several times in a row, so an item that
 * cannot actually move never traps the session. Any failure allows the stop.
 */
export declare class MissionStopHook {
    private readonly nextItemSelector;
    private readonly markers;
    private readonly runs;
    private readonly status;
    private readonly deadlineMs;
    private readonly maxConsecutiveBlocks;
    private readonly listedItemLimit;
    constructor(props: MissionStopHookProps);
    handle(harness: SubagentHarness, payload: unknown): Promise<MissionStopBlock | undefined>;
    private decide;
    private resetGuard;
    private statusWithinDeadline;
    private nextItems;
    private fingerprint;
    private reason;
}
export {};
