import { z } from "zod";
import type { JiraFieldResolution } from "./jira-field-resolution.js";
import type { JiraRequester } from "./jira-requester.js";
declare const SiteJiraFieldResolverPropsSchema: z.ZodObject<{
    requester: z.ZodCustom<JiraRequester, JiraRequester>;
    signal: z.ZodOptional<z.ZodCustom<AbortSignal, AbortSignal>>;
    requireFieldTypes: z.ZodDefault<z.ZodBoolean>;
    retryAfterFailure: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type SiteJiraFieldResolverProps = z.input<typeof SiteJiraFieldResolverPropsSchema>;
/**
 * Turns the field id or field name a mapping uses into the Jira field it
 * names, from `GET /rest/api/3/field`. An id wins over a name; names compare
 * case-insensitively and a name shared by several fields is ambiguous, with
 * every matching field returned. The field list is read once per instance;
 * a failed read is kept unless `retryAfterFailure` is set.
 */
export declare class SiteJiraFieldResolver {
    private readonly requester;
    private readonly signal;
    private readonly requireFieldTypes;
    private readonly retryAfterFailure;
    private fields;
    constructor(props: SiteJiraFieldResolverProps);
    resolve(reference: string): Promise<JiraFieldResolution>;
    private allFields;
    private readFields;
}
export {};
