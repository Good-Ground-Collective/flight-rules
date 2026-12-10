import { z } from "zod";
import { RepositoryLeaseStore } from "../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../git/repository-lease/session-lease-holders.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
declare const MissionLeaseHeartbeatPropsSchema: z.ZodObject<{
    markers: z.ZodDefault<z.ZodInstanceOf<MissionMarkerStore>>;
    leases: z.ZodDefault<z.ZodInstanceOf<RepositoryLeaseStore>>;
    holders: z.ZodDefault<z.ZodInstanceOf<SessionLeaseHolders>>;
}, z.core.$strip>;
export type MissionLeaseHeartbeatProps = z.input<typeof MissionLeaseHeartbeatPropsSchema>;
/**
 * Keeps a running mission's scope lease alive from the session's tool calls.
 * A session without a mission marker does no lease work. The lease is renewed
 * at most every 30 seconds, and a sub-agent's tool call carries its parent's
 * session id, so a parent waiting on a long ticket keeps its lease. It never
 * throws. The lease lives in the repository the mission was started in, never
 * in whichever repository a tool call happened to run.
 */
export declare class MissionLeaseHeartbeat {
    private readonly markers;
    private readonly leases;
    private readonly holders;
    constructor(props?: MissionLeaseHeartbeatProps);
    handle(harness: SubagentHarness, payload: unknown): void;
    private renewIfDue;
}
export {};
