/** Raised when a ticket's requested kind disagrees with the kind already recorded for it. */
export class TicketKindConflictError extends Error {
  override name = "TicketKindConflictError";
}

/** Raised when a ticket's requested repository disagrees with the repository already recorded for it. */
export class TicketRepositoryConflictError extends Error {
  override name = "TicketRepositoryConflictError";
}

/** Raised when the sandbox requested for a ticket, epic or initiative disagrees with the one already recorded for it. */
export class SandboxConflictError extends Error {
  override name = "SandboxConflictError";
}

/** Raised when an epic edit names nothing to change, or changes fields that only a body write can carry. */
export class EpicEditEmptyError extends Error {
  override name = "EpicEditEmptyError";
}

/** Raised when an initiative edit names nothing to change, or changes a title that only a body write can carry. */
export class InitiativeEditEmptyError extends Error {
  override name = "InitiativeEditEmptyError";
}

/** Raised when a ticket edit names nothing to change, or changes fields that only a body write can carry. */
export class TicketEditEmptyError extends Error {
  override name = "TicketEditEmptyError";
}
