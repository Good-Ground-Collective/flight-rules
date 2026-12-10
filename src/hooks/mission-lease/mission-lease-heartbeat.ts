import { isAbsolute } from "node:path";
import { z } from "zod";
import { MissionLeaseStore } from "../../tasks/mission-lease/mission-lease-store.js";
import { SessionLeaseHolders } from "../../tasks/mission-lease/session-lease-holders.js";
import { missionLeaseHeartbeatIntervalMs, missionLeaseTtlMs } from "../../tasks/mission-lease/mission-lease.schema.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";

const ToolCallPayloadSchema = z.looseObject({
  hook_event_name: z.enum(["PostToolUse", "PostToolUseFailure"]),
  session_id: z.string().min(1),
  cwd: z.string().optional(),
});

const MissionLeaseHeartbeatPropsSchema = z.object({
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  leases: z.instanceof(MissionLeaseStore).default(() => new MissionLeaseStore()),
  holders: z.instanceof(SessionLeaseHolders).default(() => new SessionLeaseHolders()),
});
export type MissionLeaseHeartbeatProps = z.input<typeof MissionLeaseHeartbeatPropsSchema>;

/**
 * Keeps a running mission's scope lease alive from the session's tool calls.
 * A session without a mission marker does no lease work. The lease is renewed
 * at most every 30 seconds, and a sub-agent's tool call carries its parent's
 * session id, so a parent waiting on a long ticket keeps its lease. It never
 * throws.
 */
export class MissionLeaseHeartbeat {
  private readonly markers: MissionMarkerStore;
  private readonly leases: MissionLeaseStore;
  private readonly holders: SessionLeaseHolders;

  constructor(props: MissionLeaseHeartbeatProps = {}) {
    const parsed = MissionLeaseHeartbeatPropsSchema.parse(props);
    this.markers = parsed.markers;
    this.leases = parsed.leases;
    this.holders = parsed.holders;
  }

  handle(harness: SubagentHarness, payload: unknown): void {
    try {
      this.renewIfDue(harness, payload);
    } catch {
      return;
    }
  }

  private renewIfDue(harness: SubagentHarness, payload: unknown): void {
    const parsed = ToolCallPayloadSchema.safeParse(payload);
    if (!parsed.success) return;

    const sessionId = parsed.data.session_id;
    const marker = this.markers.read(harness, sessionId);
    if (marker === undefined) return;

    const cwd = parsed.data.cwd !== undefined && isAbsolute(parsed.data.cwd) ? parsed.data.cwd : marker.repositoryRoot;
    const key = { kind: "scope", scope: marker.scope, id: marker.id } as const;
    const holder = this.holders.forSession(harness, sessionId);
    const lease = this.leases.read(cwd, key);
    if (lease === undefined || !this.leases.isHeldBy(lease, holder)) return;
    if (Date.now() - Date.parse(lease.renewedAt) < missionLeaseHeartbeatIntervalMs) return;

    this.leases.renew(cwd, key, holder, missionLeaseTtlMs);
  }
}
