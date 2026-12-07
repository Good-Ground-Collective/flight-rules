import { ReaderLeases } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { z } from "zod";

const MailboxRoutePropsSchema = z.object({
  sessionId: z.string().optional().describe("The resolved host session id; absent when the host has none"),
  root: z.string().min(1).describe("The mailbox root the readers keep their leases in"),
  now: z.date().describe("The instant a lease must outlive to count as fresh"),
});
export type MailboxRouteProps = z.input<typeof MailboxRoutePropsSchema>;

export type MailboxRouteDecision =
  | { route: "mailbox" }
  | { route: "host"; reason: "no-session" | "no-reader" };

export interface MailboxRoute {
  decide(props: MailboxRouteProps): MailboxRouteDecision;
}

/** Chooses the mailbox only when a session exists and some reader holds a fresh lease, because a question in an unread mailbox waits forever. */
export class LeaseMailboxRoute implements MailboxRoute {
  decide(props: MailboxRouteProps): MailboxRouteDecision {
    const parsed = MailboxRoutePropsSchema.parse(props);
    if (parsed.sessionId === undefined) return { route: "host", reason: "no-session" };
    if (!ReaderLeases.anyFresh(parsed.root, parsed.now)) return { route: "host", reason: "no-reader" };
    return { route: "mailbox" };
  }
}

export const mailboxRoute: MailboxRoute = new LeaseMailboxRoute();
