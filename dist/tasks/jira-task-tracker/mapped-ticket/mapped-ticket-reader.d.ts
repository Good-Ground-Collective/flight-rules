import { z } from "zod";
import type { BodyFormat } from "../../body-sections/body-sections.js";
import type { JiraIssue } from "../jira-interfaces.js";
import type { MappedTicketLoader } from "./mapped-ticket-loader.js";
export interface MappedTicketBody {
    body: string;
    bodyFormat?: BodyFormat;
    warnings: string[];
}
export interface MappedTicketReader {
    read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined>;
}
declare const MappedTicketReaderPropsSchema: z.ZodObject<{
    loader: z.ZodCustom<MappedTicketLoader, MappedTicketLoader>;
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
    private readonly loader;
    private readonly renderer;
    constructor(props: MappedTicketReaderProps);
    read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined>;
}
export {};
