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
 * Keeps every scope lease a session holds alive from its tool calls, whether
 * the session started a mission or took the lease with `mission lease acquire`.
 * Each lease is renewed at most every 30 seconds, and a sub-agent's tool call
 * carries its parent's session id, so a parent waiting on a long ticket keeps
 * its leases. A session that holds none costs two directory reads. It never
 * throws. Leases live in the flight-rules home; one that still lives in a
 * repository's git common directory from before the move is renewed there. A
 * session with a mission marker looks in the repository the mission was started
 * in, or the directory it was launched from, never in whichever repository a
 * tool call happened to run; one without a marker looks in the repository its
 * tool call ran in.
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
