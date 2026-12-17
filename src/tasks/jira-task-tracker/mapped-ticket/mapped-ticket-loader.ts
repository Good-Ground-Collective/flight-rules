import { z } from "zod";
import type { LoadedJiraMapping } from "../../ticket-shape/loaded-jira-mapping.js";
import type { TicketShapeStore } from "../../ticket-shape/ticket-shape-store.js";
import type { JiraIssue } from "../jira-interfaces.js";
import type { JiraRequester } from "../../ticket-shape/jira-requester.js";
import { JiraRequesterSchema } from "../../ticket-shape/jira-requester.schema.js";
import { RestJiraFieldResolver, type JiraField, type JiraFieldResolver } from "../jira-field-resolver.js";
import { descriptionFallback, type DescriptionFallback } from "./description-fallback.js";
import { mappedSectionReferences } from "./mapped-section-references.js";
import { mappedSectionComposer, type MappedSectionComposer, type MappedSections } from "./mapped-section-composer.js";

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

const IssueFieldsSchema = z.object({ fields: z.record(z.string(), z.unknown()).nullish() });

const MappedTicketLoaderPropsSchema = z.object({
  client: JiraRequesterSchema,
  site: z.string().min(1).describe("The Jira host the shape mappings are keyed by"),
  store: z.custom<TicketShapeStore>((value) => typeof value === "object" && value !== null),
});
export type MappedTicketLoaderProps = z.input<typeof MappedTicketLoaderPropsSchema>;

/**
 * Finds the ticket shape mapping that covers a Jira ticket and gathers what
 * both reading and writing it need: the Jira fields each mapped reference
 * resolves to and, for an existing ticket, the section text those fields
 * currently hold. A section whose fields are all empty is left to the
 * description when the description has it. A ticket no mapping covers loads as undefined, with no
 * request made.
 */
export class FieldMappedTicketLoader implements MappedTicketLoader {
  private readonly client: JiraRequester;
  private readonly site: string;
  private readonly store: TicketShapeStore;
  private readonly fields: JiraFieldResolver;
  private readonly composer: MappedSectionComposer = mappedSectionComposer;
  private readonly fallback: DescriptionFallback = descriptionFallback;

  constructor(props: MappedTicketLoaderProps) {
    const parsed = MappedTicketLoaderPropsSchema.parse(props);
    this.client = parsed.client;
    this.site = parsed.site;
    this.store = parsed.store;
    this.fields = new RestJiraFieldResolver({ client: parsed.client });
  }

  mappingFor(target: MappedTicketTarget): LoadedJiraMapping | undefined {
    const byName = this.store.find({ site: this.site, project: target.project, issueType: target.issueTypeName });
    const byId = this.store.find({ site: this.site, project: target.project, issueType: target.issueTypeId });

    if (byName?.issueTypes !== undefined) return byName;
    if (byId?.issueTypes !== undefined) return byId;
    return byName ?? byId;
  }

  async resolveFields(mapping: LoadedJiraMapping): Promise<Map<string, JiraField>> {
    const references = new Set(Object.values(mapping.sections).flatMap((mapped) => mappedSectionReferences.referencesOf(mapped)));
    const resolved = new Map<string, JiraField>();

    for (const reference of references) {
      const field = await this.fields.find(reference);
      if (field !== undefined) resolved.set(reference, field);
    }

    return resolved;
  }

  findField(reference: string): Promise<JiraField | undefined> {
    return this.fields.find(reference);
  }

  async load(issue: JiraIssue, description: string): Promise<LoadedMappedTicket | undefined> {
    const mapping = this.mappingFor({
      project: issue.key.slice(0, issue.key.lastIndexOf("-")),
      issueTypeName: issue.fields.issuetype?.name,
      issueTypeId: issue.fields.issuetype?.id,
    });
    if (mapping === undefined) return undefined;

    const fields = await this.resolveFields(mapping);
    const ids = [...new Set([...fields.values()].map((field) => field.id))];
    const values = ids.length === 0 ? {} : await this.values(issue.key, ids);

    const composed = this.composer.compose({ sections: mapping.sections, fields, values });
    const { sections, hidden, warnings } = this.fallback.choose(composed.sections, description);

    return { mapping, fields, composed: { sections, warnings: [...composed.warnings, ...warnings] }, hidden };
  }

  private async values(key: string, ids: string[]): Promise<Record<string, unknown>> {
    const issue = IssueFieldsSchema.parse(
      await this.client.request("GET", `/issue/${key}`, undefined, { fields: ids.join(",") }),
    );

    return issue.fields ?? {};
  }
}
