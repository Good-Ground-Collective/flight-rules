/** Raised when a ticket's requested kind disagrees with the kind already recorded for it. */
export class TicketKindConflictError extends Error {
  override name = "TicketKindConflictError";
}

/** Raised when a ticket's requested repository disagrees with the repository already recorded for it. */
export class TicketRepositoryConflictError extends Error {
  override name = "TicketRepositoryConflictError";
}

/** Raised when a ticket edit names nothing to change, or changes fields that only a body write can carry. */
export class TicketEditEmptyError extends Error {
  override name = "TicketEditEmptyError";
}
