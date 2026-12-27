/** Raised when a ticket's requested kind disagrees with the kind already recorded for it. */
export declare class TicketKindConflictError extends Error {
    name: string;
}
/** Raised when a ticket's requested repository disagrees with the repository already recorded for it. */
export declare class TicketRepositoryConflictError extends Error {
    name: string;
}
/** Raised when the sandbox requested for a ticket, epic or initiative disagrees with the one already recorded for it. */
export declare class SandboxConflictError extends Error {
    name: string;
}
/** Raised when an epic edit names nothing to change, or changes fields that only a body write can carry. */
export declare class EpicEditEmptyError extends Error {
    name: string;
}
/** Raised when an initiative edit names nothing to change, or changes a title that only a body write can carry. */
export declare class InitiativeEditEmptyError extends Error {
    name: string;
}
/** Raised when a ticket edit names nothing to change, or changes fields that only a body write can carry. */
export declare class TicketEditEmptyError extends Error {
    name: string;
}
