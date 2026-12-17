import { z } from "zod";
import { type JiraCreateField, type JiraCreateRequirement } from "./jira-field.js";
import type { JiraRequester } from "./jira-requester.js";
declare const JiraCreateMetaReaderPropsSchema: z.ZodObject<{
    requester: z.ZodCustom<JiraRequester, JiraRequester>;
    signal: z.ZodOptional<z.ZodCustom<AbortSignal, AbortSignal>>;
}, z.core.$strip>;
export type JiraCreateMetaReaderProps = z.input<typeof JiraCreateMetaReaderPropsSchema>;
export type JiraIssueTypeRef = {
    id: string;
    name: string;
};
/**
 * Pages through the issue types and the create fields Jira lists under
 * `GET /rest/api/3/issue/createmeta/{project}/issuetypes`. Two readings of a
 * type's fields exist because the readers that need them treat an unusual
 * response differently. `offeredFields` is the strict one used to verify a
 * mapping: the list must be under `fields`, a malformed `schema` is an error,
 * and paging advances by the length of each page. `requirementFields` is the
 * tolerant one used when creating a ticket: the list may be under `fields` or
 * `values`, `schema` is not read, and a field id seen on an earlier page is
 * counted once, with paging advancing by the distinct fields held. Nothing is
 * cached; callers keep what they want to reuse.
 */
export declare class JiraCreateMetaReader {
    private readonly requester;
    private readonly signal;
    constructor(props: JiraCreateMetaReaderProps);
    issueTypes(path: string): Promise<JiraIssueTypeRef[]>;
    offeredFields(path: string): Promise<JiraCreateField[]>;
    requirementFields(path: string): Promise<JiraCreateRequirement[]>;
    private collect;
    private fetchPage;
}
export {};
