import type { TicketShapeStore } from "../../ticket-shape/ticket-shape-store.js";

/** A shape store with no mappings, so a tracker under test never reads the developer's flight-rules home folder. */
export const noTicketShapes: TicketShapeStore = {
  load: () => ({ mappings: [], problems: [] }),
  find: () => undefined,
};
