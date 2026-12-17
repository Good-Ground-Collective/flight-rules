import { z } from "zod";
import type { BodyFormat } from "../../body-sections/body-sections.js";
import type { JiraIssue } from "../jira-interfaces.js";
import { mappedBodyRenderer, type MappedBodyRenderer } from "./mapped-body-renderer.js";
import type { MappedTicketLoader } from "./mapped-ticket-loader.js";

export interface MappedTicketBody {
  body: string;
  bodyFormat?: BodyFormat;
  warnings: string[];
}

export interface MappedTicketReader {
  read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined>;
}

const MappedTicketReaderPropsSchema = z.object({
  loader: z.custom<MappedTicketLoader>((value) => typeof value === "object" && value !== null),
});
export type MappedTicketReaderProps = z.input<typeof MappedTicketReaderPropsSchema>;

/**
 * Reads a ticket the way its Jira project keeps it. When the ticket shape
 * mappings cover the ticket's project and issue type, the mapped fields are
 * fetched with a second read of the issue and the body is assembled from them
 * and the description. A ticket no mapping covers returns undefined, so the
 * description stays the body as before, with no extra request.
 */
export class FieldMappedTicketReader implements MappedTicketReader {
  private readonly loader: MappedTicketLoader;
  private readonly renderer: MappedBodyRenderer = mappedBodyRenderer;

  constructor(props: MappedTicketReaderProps) {
    this.loader = MappedTicketReaderPropsSchema.parse(props).loader;
  }

  async read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined> {
    const loaded = await this.loader.load(issue, description);
    if (loaded === undefined) return undefined;

    return {
      body: this.renderer.render({ sections: loaded.composed.sections, description }),
      ...(loaded.mapping.format === undefined ? {} : { bodyFormat: loaded.mapping.format }),
      warnings: loaded.composed.warnings,
    };
  }
}
