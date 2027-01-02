import { z } from "zod";
export interface RequiredField {
    id: string;
    name: string;
}
export interface CreateFieldRequirementsQuery {
    project: string;
    issueTypeId: string;
    supplied: readonly string[];
}
export interface CreateFieldRequirements {
    unfilled(query: CreateFieldRequirementsQuery): Promise<RequiredField[]>;
}
declare const CreateFieldRequirementsPropsSchema: z.ZodObject<{
    client: z.ZodCustom<import("../../ticket-shape/jira-requester.js").JiraRequester, import("../../ticket-shape/jira-requester.js").JiraRequester>;
}, z.core.$strip>;
export type CreateFieldRequirementsProps = z.input<typeof CreateFieldRequirementsPropsSchema>;
/**
 * Lists the fields a project insists on when a ticket of one issue type is
 * created, reading every page of Jira's create metadata. A field Jira fills in
 * itself (it has a default, or it is the project, issue type or reporter) or
 * that the create request already carries is not left unfilled. A reporter the
 * request names may still be dropped, when Jira refuses it.
 */
export declare class JiraCreateFieldRequirements implements CreateFieldRequirements {
    private readonly reader;
    constructor(props: CreateFieldRequirementsProps);
    unfilled(query: CreateFieldRequirementsQuery): Promise<RequiredField[]>;
}
export {};
