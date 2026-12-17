import { z } from "zod";
import type { JiraField as SiteField } from "../ticket-shape/jira-field.js";
export type JiraField = Omit<SiteField, "schema"> & {
    schema: NonNullable<SiteField["schema"]>;
};
export interface JiraFieldResolver {
    find(reference: string): Promise<JiraField | undefined>;
}
declare const JiraFieldCatalogPropsSchema: z.ZodObject<{
    client: z.ZodCustom<import("../ticket-shape/jira-requester.js").JiraRequester, import("../ticket-shape/jira-requester.js").JiraRequester>;
}, z.core.$strip>;
export type JiraFieldCatalogProps = z.input<typeof JiraFieldCatalogPropsSchema>;
/**
 * Looks a mapped Jira field up by id, or failing that by name, for reads and
 * writes of tickets. A name shared by several fields resolves to none of them,
 * because guessing which one the project meant would read the wrong content.
 * A field Jira lists without a schema is given an empty one, and a failed read
 * of the field list is retried on the next lookup.
 */
export declare class RestJiraFieldResolver implements JiraFieldResolver {
    private readonly resolver;
    constructor(props: JiraFieldCatalogProps);
    find(reference: string): Promise<JiraField | undefined>;
}
export {};
