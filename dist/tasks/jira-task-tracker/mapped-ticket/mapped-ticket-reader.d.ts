import { z } from "zod";
import type { BodyFormat } from "../../body-sections/body-sections.js";
import type { TicketShapeStore } from "../../ticket-shape/ticket-shape-store.js";
import type { JiraIssue } from "../jira-interfaces.js";
import { type JiraRequester } from "../jira-field-resolver.js";
export interface MappedTicketBody {
    body: string;
    bodyFormat?: BodyFormat;
    warnings: string[];
}
export interface MappedTicketReader {
    read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined>;
}
declare const MappedTicketReaderPropsSchema: z.ZodObject<{
    client: z.ZodCustom<JiraRequester, JiraRequester>;
    site: z.ZodString;
    store: z.ZodCustom<TicketShapeStore, TicketShapeStore>;
}, z.core.$strip>;
export type MappedTicketReaderProps = z.input<typeof MappedTicketReaderPropsSchema>;
/**
 * Reads a ticket the way its Jira project keeps it. When the ticket shape
 * mappings cover the ticket's project and issue type, the mapped fields are
 * fetched with a second read of the issue and the body is assembled from them
 * and the description. A ticket no mapping covers returns undefined, so the
 * description stays the body as before, with no extra request.
 */
export declare class FieldMappedTicketReader implements MappedTicketReader {
    private readonly client;
    private readonly site;
    private readonly store;
    private readonly fields;
    private readonly composer;
    private readonly renderer;
    constructor(props: MappedTicketReaderProps);
    read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined>;
    private mappingFor;
    private resolve;
    private values;
}
export {};
