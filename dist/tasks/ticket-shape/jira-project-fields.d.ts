import type { JiraCreateField } from "./jira-field.js";
export type JiraIssueTypeFields = {
    name: string;
    fields: Map<string, JiraCreateField>;
};
export type JiraProjectFields = {
    /** Every field offered by any covered issue type. */
    fields: Map<string, JiraCreateField>;
    /** The fields of each covered issue type that exists in the project. */
    issueTypes: JiraIssueTypeFields[];
    unknownIssueTypes: string[];
};
