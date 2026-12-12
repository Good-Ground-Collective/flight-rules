import { z } from "zod";
import { MissionIdSchema, MissionScopeSchema } from "../../hooks/mission-marker/mission-marker.schema.js";

export const scopeLeaseTtlMs = 10 * 60_000;
export const checkoutLeaseTtlMs = 2 * 60_000;
export const checkoutLeaseRenewalIntervalMs = 30_000;
export const scopeLeaseHeartbeatIntervalMs = 30_000;
export const repositoryLeaseMaxLifetimeMs = 24 * 3_600_000;

export const LeaseHolderSchema = z.object({
  sessionId: z.string().min(1).max(200),
  harness: z.string().min(1).max(64),
  host: z.string().min(1).max(255),
});
export type LeaseHolder = z.infer<typeof LeaseHolderSchema>;

export const LeaseKeySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("scope"),
    trackerIdentity: z.string().min(1).optional().describe("The tracker the mission reads; a scope lease without one is the earlier kind, kept in the repository's git common directory"),
    scope: MissionScopeSchema,
    id: MissionIdSchema,
  }),
  z.object({ kind: z.literal("checkout") }),
]);
export type LeaseKey = z.infer<typeof LeaseKeySchema>;

const timestamp = z.iso.datetime().describe("UTC instant, ISO 8601");

export const RepositoryLeaseSchema = z.object({
  v: z.literal(1),
  kind: z.enum(["scope", "checkout"]),
  trackerIdentity: z.string().min(1).optional(),
  scope: MissionScopeSchema.optional(),
  id: MissionIdSchema.optional(),
  holder: LeaseHolderSchema,
  acquiredAt: timestamp,
  renewedAt: timestamp,
  expiresAt: timestamp.describe("Past this instant the lease no longer excludes other sessions; one further than 24 hours ahead is never live"),
});
export type RepositoryLease = z.infer<typeof RepositoryLeaseSchema>;

export type LeaseAcquisition = { acquired: true; lease: RepositoryLease } | { acquired: false; lease: RepositoryLease };
