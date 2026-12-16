import { z } from "zod";
export interface JiraRequester {
    request<T>(method: string, path: string, body?: unknown, params?: Record<string, string | number>): Promise<T>;
}
declare const JiraFieldSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    schema: z.ZodDefault<z.ZodObject<{
        type: z.ZodOptional<z.ZodString>;
        items: z.ZodOptional<z.ZodString>;
        custom: z.ZodOptional<z.ZodString>;
        system: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type JiraField = z.infer<typeof JiraFieldSchema>;
export interface JiraFieldResolver {
    find(reference: string): Promise<JiraField | undefined>;
}
declare const JiraFieldCatalogPropsSchema: z.ZodObject<{
    client: z.ZodCustom<JiraRequester, JiraRequester>;
}, z.core.$strip>;
export type JiraFieldCatalogProps = z.input<typeof JiraFieldCatalogPropsSchema>;
/**
 * Looks a Jira field up by id, or failing that by name, among the fields the
 * site lists at `GET /rest/api/3/field`. The list is fetched once per instance.
 * A name shared by several fields resolves to none of them, because guessing
 * which one the project meant would read the wrong content.
 */
export declare class RestJiraFieldResolver implements JiraFieldResolver {
    private readonly client;
    private fields;
    constructor(props: JiraFieldCatalogProps);
    find(reference: string): Promise<JiraField | undefined>;
    private list;
}
export {};
