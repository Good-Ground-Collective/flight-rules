import { z } from "zod";
import type { BodyFormat } from "../body-sections/body-sections.js";
import type { TicketShapeStore } from "../ticket-shape/ticket-shape-store.js";
import type { JiraIssue } from "./jira-interfaces.js";
import { RestJiraFieldResolver, type JiraField, type JiraFieldResolver, type JiraRequester } from "./jira-field-resolver.js";
import { mappedBodyRenderer, type MappedBodyRenderer } from "./mapped-body-renderer.js";
import { mappedSectionComposer, type MappedSectionComposer } from "./mapped-section-composer.js";

export interface MappedTicketBody {
  body: string;
  bodyFormat?: BodyFormat;
  warnings: string[];
}

export interface MappedTicketReader {
  read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined>;
}

const MappedTicketReaderPropsSchema = z.object({
  client: z.custom<JiraRequester>((value) => typeof value === "object" && value !== null),
  site: z.string().min(1).describe("The Jira host the shape mappings are keyed by"),
  store: z.custom<TicketShapeStore>((value) => typeof value === "object" && value !== null),
  fields: z.custom<JiraFieldResolver>((value) => typeof value === "object" && value !== null).optional(),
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
  private readonly client: JiraRequester;
  private readonly site: string;
  private readonly store: TicketShapeStore;
  private readonly fields: JiraFieldResolver;
  private readonly composer: MappedSectionComposer = mappedSectionComposer;
  private readonly renderer: MappedBodyRenderer = mappedBodyRenderer;

  constructor(props: MappedTicketReaderProps) {
    const parsed = MappedTicketReaderPropsSchema.parse(props);
    this.client = parsed.client;
    this.site = parsed.site;
    this.store = parsed.store;
    this.fields = parsed.fields ?? new RestJiraFieldResolver({ client: parsed.client });
  }

  async read(issue: JiraIssue, description: string): Promise<MappedTicketBody | undefined> {
    const mapping = this.mappingFor(issue);
    if (mapping === undefined) return undefined;

    const resolved = await this.resolve(mapping.sections);
    const ids = [...new Set([...resolved.values()].map((field) => field.id))];
    const values = ids.length === 0 ? {} : await this.values(issue.key, ids);
    const composed = this.composer.compose({ sections: mapping.sections, fields: resolved, values });

    return {
      body: this.renderer.render({ sections: composed.sections, description }),
      ...(mapping.format === undefined ? {} : { bodyFormat: mapping.format }),
      warnings: composed.warnings,
    };
  }

  private mappingFor(issue: JiraIssue) {
    const project = issue.key.slice(0, issue.key.lastIndexOf("-"));
    const byName = this.store.find({ site: this.site, project, issueType: issue.fields.issuetype?.name });
    const byId = this.store.find({ site: this.site, project, issueType: issue.fields.issuetype?.id });

    if (byName?.issueTypes !== undefined) return byName;
    if (byId?.issueTypes !== undefined) return byId;
    return byName ?? byId;
  }

  private async resolve(sections: Record<string, string | Record<string, string>>): Promise<Map<string, JiraField>> {
    const references = new Set(
      Object.values(sections).flatMap((mapped) => (typeof mapped === "string" ? [mapped] : Object.values(mapped))),
    );
    const resolved = new Map<string, JiraField>();

    for (const reference of references) {
      const field = await this.fields.find(reference);
      if (field !== undefined) resolved.set(reference, field);
    }

    return resolved;
  }

  private async values(key: string, ids: string[]): Promise<Record<string, unknown>> {
    const issue = await this.client.request<{ fields?: Record<string, unknown> }>("GET", `/issue/${key}`, undefined, {
      fields: ids.join(","),
    });

    return issue.fields ?? {};
  }
}
