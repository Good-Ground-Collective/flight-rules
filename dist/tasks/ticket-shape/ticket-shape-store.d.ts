import type { LoadedJiraMapping } from "./loaded-jira-mapping.js";
import type { TicketShapeLoad } from "./ticket-shape-load.js";
import type { TicketShapeLookup } from "./ticket-shape-lookup.js";
export interface TicketShapeStore {
    load(): TicketShapeLoad;
    find(lookup: TicketShapeLookup): LoadedJiraMapping | undefined;
}
