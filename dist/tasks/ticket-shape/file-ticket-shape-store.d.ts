import { z } from "zod";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import type { LoadedJiraMapping } from "./loaded-jira-mapping.js";
import type { TicketShapeLoad } from "./ticket-shape-load.js";
import type { TicketShapeLookup } from "./ticket-shape-lookup.js";
import type { TicketShapeStore } from "./ticket-shape-store.js";
declare const FileTicketShapeStorePropsSchema: z.ZodObject<{
    home: z.ZodDefault<z.ZodInstanceOf<FlightRulesHome>>;
}, z.core.$strip>;
export type FileTicketShapeStoreProps = z.input<typeof FileTicketShapeStorePropsSchema>;
/**
 * Reads the ticket shape mappings in the flight-rules home folder:
 * `config.json` first, then every `*.json` in `config.d/` in file-name order.
 * Both are optional. A symlink to a regular file counts as that file; a
 * broken link, or one to anything else, is reported as a problem naming the
 * link. A file that cannot be read or does not validate contributes no
 * mappings and is reported as a problem naming it; the other files still
 * load. Sites compare by host name, so `https://example.atlassian.net/` and
 * `example.atlassian.net` are the same site and a port is ignored, and
 * project keys and issue type names compare case-insensitively. When
 * mappings overlap, the later one wins, and a mapping that lists the issue
 * type beats one that covers every type.
 *
 * The folder is read once per instance, on first use. An instance does not
 * see files edited after that first load; create a new instance to re-read.
 */
export declare class FileTicketShapeStore implements TicketShapeStore {
    private readonly home;
    private loaded;
    constructor(props?: FileTicketShapeStoreProps);
    load(): TicketShapeLoad;
    find(lookup: TicketShapeLookup): LoadedJiraMapping | undefined;
    private read;
    private shapeFilesInDirectory;
    private regularFileProblem;
    private readIfPresent;
    private siteHost;
    private isMissing;
    private messageOf;
}
export {};
