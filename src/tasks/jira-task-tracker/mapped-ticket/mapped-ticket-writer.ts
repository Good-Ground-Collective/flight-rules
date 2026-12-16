import { z } from "zod";
import { sectionHeadingCatalog } from "../../body-sections/section-heading-catalog.js";
import type { LoadedJiraMapping } from "../../ticket-shape/loaded-jira-mapping.js";
import type { JiraIssue } from "../jira-interfaces.js";
import { RestJiraFieldResolver, type JiraField, type JiraFieldResolver, type JiraRequester } from "../jira-field-resolver.js";
import { JiraCreateFieldRequirements, type CreateFieldRequirements } from "./create-field-requirements.js";
import { mappedSectionReferences } from "./mapped-section-references.js";
import { mappedBodySplitter, type MappedBodySplitter } from "./mapped-body-splitter.js";
import { mappedFieldValueEncoder, type MappedFieldValueEncoder } from "./mapped-field-value-encoder.js";
import type { MappedTicketLoader, MappedTicketTarget } from "./mapped-ticket-loader.js";
import {
  EmptyRequiredSectionError,
  ReadOnlyMappedSectionError,
  UnwritableRequiredFieldError,
  type ReadOnlySectionProblem,
} from "./mapped-ticket-errors.js";

export interface MappedWritePlan {
  fields: Record<string, unknown>;
  description: string;
}

export interface MappedNewTicket {
  target: MappedTicketTarget & { issueTypeName: string; issueTypeId: string };
  body: string;
  supplied: readonly string[];
}

export interface MappedTicketWriter {
  planEdit(issue: JiraIssue, body: string, description: string): Promise<MappedWritePlan | undefined>;
  planCreate(ticket: MappedNewTicket): Promise<MappedWritePlan | undefined>;
}

const MappedTicketWriterPropsSchema = z.object({
  loader: z.custom<MappedTicketLoader>((value) => typeof value === "object" && value !== null),
  client: z.custom<JiraRequester>((value) => typeof value === "object" && value !== null),
});
export type MappedTicketWriterProps = z.input<typeof MappedTicketWriterPropsSchema>;

const descriptionFieldId = "description";

interface SectionKnowledge {
  mapping: LoadedJiraMapping;
  fields: ReadonlyMap<string, JiraField>;
  current: Readonly<Record<string, string>>;
  description?: string;
  slugs: string[];
}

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
 * own description field, which the rest of the body already fills. Everything
 * is decided before any request that changes Jira, so the caller sends one
 * write.
 */
export class FieldMappedTicketWriter implements MappedTicketWriter {
  private readonly loader: MappedTicketLoader;
  private readonly requirements: CreateFieldRequirements;
  private readonly catalog: JiraFieldResolver;
  private readonly splitter: MappedBodySplitter = mappedBodySplitter;
  private readonly encoder: MappedFieldValueEncoder = mappedFieldValueEncoder;

  constructor(props: MappedTicketWriterProps) {
    const parsed = MappedTicketWriterPropsSchema.parse(props);
    this.loader = parsed.loader;
    this.requirements = new JiraCreateFieldRequirements({ client: parsed.client });
    this.catalog = new RestJiraFieldResolver({ client: parsed.client });
  }

  async planEdit(issue: JiraIssue, body: string, description: string): Promise<MappedWritePlan | undefined> {
    const loaded = await this.loader.load(issue);
    if (loaded === undefined) return undefined;

    return this.plan(
      { mapping: loaded.mapping, fields: loaded.fields, current: loaded.composed.sections, description, slugs: Object.keys(loaded.composed.sections) },
      body,
    );
  }

  async planCreate(ticket: MappedNewTicket): Promise<MappedWritePlan | undefined> {
    const mapping = this.loader.mappingFor(ticket.target);
    if (mapping === undefined) return undefined;

    const fields = await this.loader.resolveFields(mapping);
    const slugs = Object.entries(mapping.sections)
      .filter(([, mapped]) => mappedSectionReferences.referencesOf(mapped).some((reference) => fields.has(reference)))
      .map(([slug]) => slug);
    const plan = this.plan({ mapping, fields, current: {}, slugs }, ticket.body);

    const unfilled = await this.requirements.unfilled({
      project: ticket.target.project,
      issueTypeId: ticket.target.issueTypeId,
      supplied: [...ticket.supplied, ...Object.keys(plan.fields)],
    });
    const sectionOf = this.sectionsWritingFields(mapping, fields);
    const unwritable = unfilled.filter((field) => !sectionOf.has(field.id));
    const emptied = unfilled.flatMap((field) => {
      const slug = sectionOf.get(field.id);
      return slug === undefined ? [] : [{ ...field, section: sectionHeadingCatalog.forSlug(slug).heading }];
    });
    if (unwritable.length > 0) {
      throw new UnwritableRequiredFieldError({
        project: ticket.target.project,
        issueType: ticket.target.issueTypeName,
        fields: unwritable,
        typedFieldIds: await this.typedFieldIds(unwritable),
      });
    }
    if (emptied.length > 0) {
      throw new EmptyRequiredSectionError({
        project: ticket.target.project,
        issueType: ticket.target.issueTypeName,
        fields: emptied,
      });
    }

    return plan;
  }

  /** A required field is typed when Jira's catalog lists it as a kind the encoder cannot write, whether or not a section maps to it. */
  private async typedFieldIds(required: readonly { id: string }[]): Promise<Set<string>> {
    const typed = new Set<string>();

    for (const { id } of required) {
      const field = await this.catalog.find(id);
      if (field !== undefined && this.encoder.encode(field, "") === undefined) typed.add(id);
    }

    return typed;
  }

  /** Only a field the encoder can write counts: a typed field's section is read-only, so filling it cannot satisfy the project. */
  private sectionsWritingFields(mapping: LoadedJiraMapping, fields: ReadonlyMap<string, JiraField>): Map<string, string> {
    const sectionOf = new Map<string, string>();

    for (const [slug, mapped] of Object.entries(mapping.sections)) {
      const field = typeof mapped === "string" ? fields.get(mapped) : undefined;
      if (field !== undefined && field.id !== descriptionFieldId && this.encoder.encode(field, "") !== undefined) sectionOf.set(field.id, slug);
    }

    return sectionOf;
  }

  private plan(known: SectionKnowledge, body: string): MappedWritePlan {
    const split = this.splitter.split(
      body,
      known.slugs,
      known.description === undefined ? undefined : { sections: known.current, description: known.description },
    );
    const fields: Record<string, unknown> = {};
    const refused: ReadOnlySectionProblem[] = [];

    for (const slug of known.slugs) {
      const next = this.normalized(split.sections[slug] ?? "");
      if (next === this.normalized(known.current[slug] ?? "")) continue;

      const target = this.writeTarget(known, slug, next);
      if ("problem" in target) refused.push(target.problem);
      else fields[target.fieldId] = target.value;
    }

    if (refused.length > 0) throw new ReadOnlyMappedSectionError({ sections: refused });

    return { fields, description: split.description };
  }

  private writeTarget(
    known: SectionKnowledge,
    slug: string,
    text: string,
  ): { fieldId: string; value: unknown } | { problem: ReadOnlySectionProblem } {
    const mapped = known.mapping.sections[slug];
    const section = sectionHeadingCatalog.forSlug(slug).heading;
    const references = mapped === undefined ? [] : mappedSectionReferences.referencesOf(mapped);
    const names = references.map((reference) => this.fieldLabel(known.fields.get(reference), reference));

    if (typeof mapped !== "string") {
      return { problem: { section, fields: names, reason: "it is built from several fields" } };
    }

    const field = known.fields.get(mapped);
    if (field?.id === descriptionFieldId) {
      return { problem: { section, fields: names, reason: "it is mapped to Jira's description field, which holds the rest of the body" } };
    }

    const encoded = field === undefined ? undefined : this.encoder.encode(field, text);
    if (field === undefined || encoded === undefined) {
      const reason = field === undefined ? "its field was not found in Jira" : this.encoder.describeUnwritable(field);
      return { problem: { section, fields: names, reason } };
    }

    return { fieldId: field.id, value: encoded.value };
  }

  private fieldLabel(field: JiraField | undefined, reference: string): string {
    return field === undefined ? reference : `${field.name} (${field.id})`;
  }

  private normalized(text: string): string {
    return text.replaceAll("\r\n", "\n").trim();
  }
}
