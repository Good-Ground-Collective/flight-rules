import type { LoadedJiraMapping } from "./loaded-jira-mapping.js";
import type { TicketShapeProblem } from "./ticket-shape-problem.js";
export interface TicketShapeLoad {
    mappings: LoadedJiraMapping[];
    problems: TicketShapeProblem[];
}
