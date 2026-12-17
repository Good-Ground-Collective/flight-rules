import { z } from "zod";
import { sectionHeadingCatalog } from "../../body-sections/section-heading-catalog.js";
import type { LoadedJiraMapping } from "../../ticket-shape/loaded-jira-mapping.js";
import type { JiraIssue } from "../jira-interfaces.js";
import { JiraRequesterSchema } from "../../ticket-shape/jira-requester.schema.js";
import type { JiraField } from "../jira-field-resolver.js";
import type { MediaLookup } from "../markdown-adf.js";
import { JiraCreateFieldRequirements, type CreateFieldRequirements } from "./create-field-requirements.js";
import { descriptionFallback, type DescriptionFallback } from "./description-fallback.js";
import { mappedSectionReferences } from "./mapped-section-references.js";
import { mappedBodySplitter, type MappedBodySplitter, type SplitMappedBody } from "./mapped-body-splitter.js";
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
  /** The description carries text the body did not show, so its images still need resolving. */
  keepsHiddenText: boolean;
}

export interface MappedNewTicket {
  target: MappedTicketTarget & { issueTypeName: string; issueTypeId: string };
  body: string;
  supplied: readonly string[];
}

export interface MappedTicketWriter {
  planEdit(issue: JiraIssue, body: string, description: string, media?: MediaLookup): Promise<MappedWritePlan | undefined>;
  planCreate(ticket: MappedNewTicket): Promise<MappedWritePlan | undefined>;
}

const MappedTicketWriterPropsSchema = z.object({
  loader: z.custom<MappedTicketLoader>((value) => typeof value === "object" && value !== null),
  client: JiraRequesterSchema,
});
export type MappedTicketWriterProps = z.input<typeof MappedTicketWriterPropsSchema>;

const descriptionFieldId = "description";

interface SectionKnowledge {
  mapping: LoadedJiraMapping;
  fields: ReadonlyMap<string, JiraField>;
  current: Readonly<Record<string, string>>;
  description?: string;
  slugs: string[];
  hidden: readonly string[];
  media?: MediaLookup;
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
 * own description field, which the rest of the body already fills. When such
 * a section's fields are all empty there is nothing to contradict, so its text
 * goes to the description, where reads fall back to it. A description copy
 * hidden behind a section's fields is kept unless the edit empties the
 * section. Everything
 * is decided before any request that changes Jira, so the caller sends one
 * write.
 */
export class FieldMappedTicketWriter implements MappedTicketWriter {
  private readonly loader: MappedTicketLoader;
  private readonly requirements: CreateFieldRequirements;
  private readonly splitter: MappedBodySplitter = mappedBodySplitter;
  private readonly encoder: MappedFieldValueEncoder = mappedFieldValueEncoder;
  private readonly fallback: DescriptionFallback = descriptionFallback;

  constructor(props: MappedTicketWriterProps) {
    const parsed = MappedTicketWriterPropsSchema.parse(props);
    this.loader = parsed.loader;
    this.requirements = new JiraCreateFieldRequirements({ client: parsed.client });
  }

  async planEdit(
    issue: JiraIssue,
    body: string,
    description: string,
    media: MediaLookup = {},
  ): Promise<MappedWritePlan | undefined> {
    const loaded = await this.loader.load(issue, description);
    if (loaded === undefined) return undefined;

    return this.plan(
      { mapping: loaded.mapping, fields: loaded.fields, current: loaded.composed.sections, description, slugs: Object.keys(loaded.composed.sections), hidden: loaded.hidden, media },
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
    const plan = this.plan({ mapping, fields, current: {}, slugs, hidden: [] }, ticket.body);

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
      const field = await this.loader.findField(id);
      if (field !== undefined && !this.encoder.writes(field)) typed.add(id);
    }

    return typed;
  }

  /** Only a field the encoder can write counts: a typed field's section is read-only, so filling it cannot satisfy the project. */
  private sectionsWritingFields(mapping: LoadedJiraMapping, fields: ReadonlyMap<string, JiraField>): Map<string, string> {
    const sectionOf = new Map<string, string>();

    for (const [slug, mapped] of Object.entries(mapping.sections)) {
      const field = typeof mapped === "string" ? fields.get(mapped) : undefined;
      if (field !== undefined && field.id !== descriptionFieldId && this.encoder.writes(field)) sectionOf.set(field.id, slug);
    }

    return sectionOf;
  }

  private plan(known: SectionKnowledge, body: string): MappedWritePlan {
    const first = this.split(known, body, known.slugs);
    const slugs = known.slugs.filter((slug) => !this.belongsInDescription(known, slug, first.sections[slug]));
    const split = slugs.length === known.slugs.length ? first : this.split(known, body, slugs);
    const fields: Record<string, unknown> = {};
    const refused: ReadOnlySectionProblem[] = [];

    for (const slug of slugs) {
      const next = this.normalized(split.sections[slug] ?? "");
      if (next === this.normalized(known.current[slug] ?? "")) continue;

      const target = this.writeTarget(known, slug, next);
      if ("problem" in target) refused.push(target.problem);
      else fields[target.fieldId] = target.value;
    }

    if (refused.length > 0) throw new ReadOnlyMappedSectionError({ sections: refused });

    const kept = known.hidden.filter((slug) => this.normalized(split.sections[slug] ?? "").length > 0);
    return {
      fields,
      description: this.fallback.restore(split.description, known.description ?? "", kept),
      keepsHiddenText: kept.length > 0,
    };
  }

  private split(known: SectionKnowledge, body: string, slugs: readonly string[]): SplitMappedBody {
    return this.splitter.split(
      body,
      slugs,
      known.description === undefined ? undefined : { sections: known.current, description: known.description },
    );
  }

  /** New text for a section no field holds yet and flight-rules cannot write to its fields. */
  private belongsInDescription(known: SectionKnowledge, slug: string, text: string | undefined): boolean {
    if (this.normalized(text ?? "").length === 0 || this.normalized(known.current[slug] ?? "").length > 0) return false;

    const mapped = known.mapping.sections[slug];
    if (typeof mapped !== "string") return true;

    const field = known.fields.get(mapped);
    return field !== undefined && field.id !== descriptionFieldId && !this.encoder.writes(field);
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

    const encoded = field === undefined ? undefined : this.encoder.encode(field, text, known.media);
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
