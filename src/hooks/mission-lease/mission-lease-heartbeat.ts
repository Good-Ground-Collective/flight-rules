import { z } from "zod";
import { RepositoryLeaseStore } from "../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../git/repository-lease/session-lease-holders.js";
import { scopeLeaseHeartbeatIntervalMs, scopeLeaseTtlMs } from "../../git/repository-lease/repository-lease.schema.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";

const ToolCallPayloadSchema = z.looseObject({
  hook_event_name: z.enum(["PostToolUse", "PostToolUseFailure"]),
  session_id: z.string().min(1),
  cwd: z.string().min(1).optional(),
});

const MissionLeaseHeartbeatPropsSchema = z.object({
  markers: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  holders: z.instanceof(SessionLeaseHolders).default(() => new SessionLeaseHolders()),
});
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
 * in, or the directory it was launched from, and in every repository the
 * mission recorded, never in whichever repository a
 * tool call happened to run; one without a marker looks in the repository its
 * tool call ran in.
 */
export class MissionLeaseHeartbeat {
  private readonly markers: MissionMarkerStore;
  private readonly leases: RepositoryLeaseStore;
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
    const primary = marker?.repositoryRoot ?? marker?.launchDir ?? parsed.data.cwd;
    const directories = [primary, ...(marker?.repositories ?? []).map((entry) => entry.mainCheckout)];

    const holder = this.holders.forSession(harness, sessionId);
    for (const cwd of [...new Set(directories)]) {
      for (const lease of this.leases.listScopes(cwd)) {
        if (lease.scope === undefined || lease.id === undefined || !this.leases.isHeldBy(lease, holder)) continue;
        if (Date.now() - Date.parse(lease.renewedAt) < scopeLeaseHeartbeatIntervalMs) continue;
        const identity = lease.trackerIdentity === undefined ? {} : { trackerIdentity: lease.trackerIdentity };
        this.leases.renew(cwd, { kind: "scope", ...identity, scope: lease.scope, id: lease.id }, holder, scopeLeaseTtlMs);
      }
    }
  }
}
