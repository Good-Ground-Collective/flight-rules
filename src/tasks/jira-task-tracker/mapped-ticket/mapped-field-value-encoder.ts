import type { JiraField } from "../jira-field-resolver.js";
import { markdownAdfConverter, type MarkdownAdfConverter } from "../markdown-adf.js";

export interface EncodedFieldValue {
  value: unknown;
}

export interface MappedFieldValueEncoder {
  encode(field: JiraField, text: string): EncodedFieldValue | undefined;
  describeUnwritable(field: JiraField): string;
}

const richTextCustomType = "com.atlassian.jira.plugin.system.customfieldtypes:textarea";
const plainTextCustomType = "com.atlassian.jira.plugin.system.customfieldtypes:textfield";
const richTextSystemFields = ["description", "environment"];

/**
 * Turns section text into the value a Jira text field accepts, reading the
 * field's schema: a multi-line text field takes an Atlassian document, a
 * single-line one takes a string. Every other kind of field (options, dates,
 * links, users, numbers, read-only fields) is not text flight-rules writes,
 * so it encodes to nothing. Empty text clears the field.
 */
export class SchemaMappedFieldValueEncoder implements MappedFieldValueEncoder {
  private readonly converter: MarkdownAdfConverter = markdownAdfConverter;

  encode(field: JiraField, text: string): EncodedFieldValue | undefined {
    const kind = this.kindOf(field);
    if (kind === undefined) return undefined;
    if (text.length === 0) return { value: null };

    return { value: kind === "rich-text" ? this.converter.toAdf(text) : text };
  }

  describeUnwritable(field: JiraField): string {
    const { type, items, custom } = field.schema;
    const label = custom ?? (items === undefined ? type : `${type ?? "unknown"} of ${items}`) ?? "unknown";

    return `"${field.name}" (${field.id}) is a ${label} field, which flight-rules reads but does not write`;
  }

  private kindOf(field: JiraField): "rich-text" | "plain-text" | undefined {
    const { type, custom, system } = field.schema;
    if (type !== undefined && type !== "string") return undefined;
    if (custom === richTextCustomType) return "rich-text";
    if (custom === plainTextCustomType) return "plain-text";
    if (custom !== undefined) return undefined;
    if (system !== undefined) return richTextSystemFields.includes(system) ? "rich-text" : undefined;

    return type === "string" ? "plain-text" : undefined;
  }
}

export const mappedFieldValueEncoder: MappedFieldValueEncoder = new SchemaMappedFieldValueEncoder();
