import { z } from "zod";
import type { JiraProjectFields } from "./jira-project-fields.js";
import type { JiraRequester } from "./jira-requester.js";
declare const JiraProjectFieldScopePropsSchema: z.ZodObject<{
    requester: z.ZodCustom<JiraRequester, JiraRequester>;
    signal: z.ZodOptional<z.ZodCustom<AbortSignal, AbortSignal>>;
}, z.core.$strip>;
export type JiraProjectFieldScopeProps = z.input<typeof JiraProjectFieldScopePropsSchema>;
/**
 * The fields a Jira project accepts, read from
 * `GET /rest/api/3/issue/createmeta/{project}/issuetypes/{type}` for each
 * issue type a mapping covers (every type of the project when the mapping
 * lists none). `fields` is the union across those types; `issueTypes` keeps each
 * type apart so a caller can require a field on every listed type. Each
 * project's issue type list and each type's field list is read once per
 * instance.
 */
export declare class JiraProjectFieldScope {
    private readonly requester;
    private readonly signal;
    private readonly issueTypeLists;
    private readonly createFieldLists;
    constructor(props: JiraProjectFieldScopeProps);
    fieldsFor(project: string, issueTypes: string[] | undefined): Promise<JiraProjectFields>;
    private issueTypesOf;
    private createFieldsOf;
    private pages;
}
export {};
