import { z } from "zod";
import type { JiraFieldResolution } from "./jira-field-resolution.js";
import type { JiraRequester } from "./jira-requester.js";
declare const JiraFieldResolverPropsSchema: z.ZodObject<{
    requester: z.ZodCustom<JiraRequester, JiraRequester>;
    signal: z.ZodOptional<z.ZodCustom<AbortSignal, AbortSignal>>;
}, z.core.$strip>;
export type JiraFieldResolverProps = z.input<typeof JiraFieldResolverPropsSchema>;
/**
 * Turns the field id or field name a mapping uses into the Jira field it
 * names, from `GET /rest/api/3/field`. An id wins over a name; names compare
 * case-insensitively and a name shared by several fields is ambiguous. The
 * field list is read once per instance.
 */
export declare class JiraFieldResolver {
    private readonly requester;
    private readonly signal;
    private fields;
    constructor(props: JiraFieldResolverProps);
    resolve(reference: string): Promise<JiraFieldResolution>;
    private allFields;
}
export {};
