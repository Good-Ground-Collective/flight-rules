import { z } from "zod";
import type { JiraIssue } from "../jira-interfaces.js";
import type { MediaLookup } from "../markdown-adf.js";
import type { MappedTicketLoader, MappedTicketTarget } from "./mapped-ticket-loader.js";
export interface MappedWritePlan {
    fields: Record<string, unknown>;
    description: string;
    /** The description carries text the body did not show, so its images still need resolving. */
    keepsHiddenText: boolean;
}
export interface MappedNewTicket {
    target: MappedTicketTarget & {
        issueTypeName: string;
        issueTypeId: string;
    };
    body: string;
    supplied: readonly string[];
}
export interface MappedTicketWriter {
    planEdit(issue: JiraIssue, body: string, description: string, media?: MediaLookup): Promise<MappedWritePlan | undefined>;
    planCreate(ticket: MappedNewTicket): Promise<MappedWritePlan | undefined>;
}
declare const MappedTicketWriterPropsSchema: z.ZodObject<{
    loader: z.ZodCustom<MappedTicketLoader, MappedTicketLoader>;
    client: z.ZodCustom<import("../../ticket-shape/jira-requester.js").JiraRequester, import("../../ticket-shape/jira-requester.js").JiraRequester>;
}, z.core.$strip>;
export type MappedTicketWriterProps = z.input<typeof MappedTicketWriterPropsSchema>;
/**
 * Decides where each part of a body goes on a mapped Jira project. A section
 * on one text field is written to that field, as an Atlassian document or a
 * string by the field's schema, and only when its text differs from what the
 * field reads as now, so a section left alone is never rewritten (reads lower
 * its headings, and writing that back would change the field). Every other
 * part of the body is the description. A section built from several fields or
 * from typed fields cannot be written: when the body leaves it as read the
 * write skips it, and when the body changes it nothing is written and the
 * error names the section and its fields; so does a section mapped to Jira's
 * own description field, which the rest of the body already fills. When such a
 * section's fields are all empty there is nothing to contradict, so its text
 * goes to the description, where reads fall back to it. A description copy
 * hidden behind a section's fields is kept unless the edit empties the
 * section. Everything is decided before any request that changes Jira, so the
 * caller sends one write.
 */
export declare class FieldMappedTicketWriter implements MappedTicketWriter {
    private readonly loader;
    private readonly requirements;
    private readonly splitter;
    private readonly encoder;
    private readonly fallback;
    constructor(props: MappedTicketWriterProps);
    planEdit(issue: JiraIssue, body: string, description: string, media?: MediaLookup): Promise<MappedWritePlan | undefined>;
    planCreate(ticket: MappedNewTicket): Promise<MappedWritePlan | undefined>;
    /** A required field is typed when Jira's catalog lists it as a kind the encoder cannot write, whether or not a section maps to it. */
    private typedFieldIds;
    /** Only a field the encoder can write counts: a typed field's section is read-only, so filling it cannot satisfy the project. */
    private sectionsWritingFields;
    private plan;
    private split;
    /** New text for a section no field holds yet and flight-rules cannot write to its fields. */
    private belongsInDescription;
    private writeTarget;
    private fieldLabel;
    private normalized;
}
export {};
