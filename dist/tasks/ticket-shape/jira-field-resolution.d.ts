import type { JiraField } from "./jira-field.js";
export type JiraFieldResolution = {
    kind: "found";
    field: JiraField;
} | {
    kind: "missing";
} | {
    kind: "ambiguous";
    fields: JiraField[];
};
