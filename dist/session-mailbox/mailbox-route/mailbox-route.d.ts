import { z } from "zod";
declare const MailboxRoutePropsSchema: z.ZodObject<{
    sessionId: z.ZodOptional<z.ZodString>;
    root: z.ZodString;
    now: z.ZodDate;
}, z.core.$strip>;
export type MailboxRouteProps = z.input<typeof MailboxRoutePropsSchema>;
export type MailboxRouteDecision = {
    route: "mailbox";
} | {
    route: "host";
    reason: "no-session" | "no-reader";
};
export interface MailboxRoute {
    decide(props: MailboxRouteProps): MailboxRouteDecision;
}
/** Chooses the mailbox only when a session exists and some reader holds a fresh lease, because a question in an unread mailbox waits forever. */
export declare class LeaseMailboxRoute implements MailboxRoute {
    decide(props: MailboxRouteProps): MailboxRouteDecision;
}
export declare const mailboxRoute: MailboxRoute;
export {};
