import { z } from "zod";
import type { LoadedJiraMapping } from "../../ticket-shape/loaded-jira-mapping.js";
import type { TicketShapeStore } from "../../ticket-shape/ticket-shape-store.js";
import type { JiraIssue } from "../jira-interfaces.js";
import type { JiraRequester } from "../../ticket-shape/jira-requester.js";
import { type JiraField } from "../jira-field-resolver.js";
import { type MappedSections } from "./mapped-section-composer.js";
export interface MappedTicketTarget {
    project: string;
    issueTypeName?: string | undefined;
    issueTypeId?: string | undefined;
}
export interface LoadedMappedTicket {
    mapping: LoadedJiraMapping;
    fields: ReadonlyMap<string, JiraField>;
    composed: MappedSections;
    /** Sections shown from their fields whose other copy stays in the description. */
    hidden: string[];
}
export interface MappedTicketLoader {
    mappingFor(target: MappedTicketTarget): LoadedJiraMapping | undefined;
    resolveFields(mapping: LoadedJiraMapping): Promise<Map<string, JiraField>>;
    findField(reference: string): Promise<JiraField | undefined>;
    load(issue: JiraIssue, description: string): Promise<LoadedMappedTicket | undefined>;
}
declare const MappedTicketLoaderPropsSchema: z.ZodObject<{
    client: z.ZodCustom<JiraRequester, JiraRequester>;
    site: z.ZodString;
    store: z.ZodCustom<TicketShapeStore, TicketShapeStore>;
}, z.core.$strip>;
export type MappedTicketLoaderProps = z.input<typeof MappedTicketLoaderPropsSchema>;
/**
 * Finds the ticket shape mapping that covers a Jira ticket and gathers what
 * both reading and writing it need: the Jira fields each mapped reference
 * resolves to and, for an existing ticket, the section text those fields
 * currently hold. A section whose fields are all empty is left to the
 * description when the description has it. A ticket no mapping covers loads as
 * undefined, with no request made.
 */
export declare class FieldMappedTicketLoader implements MappedTicketLoader {
    private readonly client;
    private readonly site;
    private readonly store;
    private readonly fields;
    private readonly composer;
    private readonly fallback;
    constructor(props: MappedTicketLoaderProps);
    mappingFor(target: MappedTicketTarget): LoadedJiraMapping | undefined;
    resolveFields(mapping: LoadedJiraMapping): Promise<Map<string, JiraField>>;
    findField(reference: string): Promise<JiraField | undefined>;
    load(issue: JiraIssue, description: string): Promise<LoadedMappedTicket | undefined>;
    private values;
}
export {};
