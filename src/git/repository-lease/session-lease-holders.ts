import { hostname } from "node:os";
import { z } from "zod";
import { EnvHostSession, type HostSession } from "../../session-mailbox/host-session/host-session.js";
import { LeaseHolderSchema, type LeaseHolder, type RepositoryLease } from "./repository-lease.schema.js";

const SessionLeaseHoldersPropsSchema = z.object({
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null).default(() => new EnvHostSession()),
  host: z.string().min(1).default(() => hostname()),
});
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
export class SessionLeaseHolders {
  private readonly session: HostSession;
  private readonly host: string;

  constructor(props: SessionLeaseHoldersProps = {}) {
    const parsed = SessionLeaseHoldersPropsSchema.parse(props);
    this.session = parsed.session;
    this.host = parsed.host;
  }

  forSession(harness: string, sessionId: string): LeaseHolder {
    return LeaseHolderSchema.parse({ sessionId, harness, host: this.host });
  }

  /** The session the environment names; without one, a holder with session id `unknown`, flagged as not known. */
  fromEnvironment(env: Record<string, string | undefined>): ResolvedLeaseHolder {
    const session = this.session.resolve({ env: { ...env } });
    if (session === undefined) return { holder: this.forSession("unknown", "unknown"), sessionKnown: false };
    return { holder: this.forSession(session.host === "codex" ? "codex" : "claude-code", session.sessionId), sessionKnown: true };
  }

  describeHolder(lease: RepositoryLease): string {
    const { sessionId, harness, host } = lease.holder;
    return `session ${sessionId} (harness ${harness}, host ${host}) until ${lease.expiresAt}`;
  }
}
