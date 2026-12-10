import { z } from "zod";
import { type HostSession } from "../../session-mailbox/host-session/host-session.js";
import { type LeaseHolder, type RepositoryLease } from "./repository-lease.schema.js";
declare const SessionLeaseHoldersPropsSchema: z.ZodObject<{
    session: z.ZodDefault<z.ZodCustom<HostSession, HostSession>>;
    host: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type SessionLeaseHoldersProps = z.input<typeof SessionLeaseHoldersPropsSchema>;
export interface ResolvedLeaseHolder {
    holder: LeaseHolder;
    sessionKnown: boolean;
}
/**
 * Names who holds a lease: the session id, the harness running it and the
 * machine or container hostname. Paths are never part of the identity, since a
 * host and a container mounting the same repository see different paths.
 */
export declare class SessionLeaseHolders {
    private readonly session;
    private readonly host;
    constructor(props?: SessionLeaseHoldersProps);
    forSession(harness: string, sessionId: string): LeaseHolder;
    /** The session the environment names; without one, a holder with session id `unknown`, flagged as not known. */
    fromEnvironment(env: Record<string, string | undefined>): ResolvedLeaseHolder;
    describeHolder(lease: RepositoryLease): string;
}
export {};
