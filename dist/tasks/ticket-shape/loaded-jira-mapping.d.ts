import type { JiraMapping } from "./ticket-shape.schema.js";
export type LoadedJiraMapping = JiraMapping & {
    file: string;
};
