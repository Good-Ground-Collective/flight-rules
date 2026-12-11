/** Raised when a ticket's requested kind disagrees with the kind already recorded for it. */
export class TicketKindConflictError extends Error {
  override name = "TicketKindConflictError";
}
