import type { AdfNode } from "./adf.js";
import type { JiraField } from "./jira-field-resolver.js";
import { markdownAdfConverter, type MarkdownAdfConverter } from "./markdown-adf.js";

export interface MappedFieldText {
  text: string;
  unsupportedType?: string;
}

export interface MappedFieldTextRenderer {
  render(field: JiraField, value: unknown): MappedFieldText;
}

const urlFieldType = "com.atlassian.jira.plugin.system.customfieldtypes:url";

/**
 * Turns one Jira field value into the markdown text a ticket section carries,
 * reading the field's schema rather than guessing from the value: rich text
 * (ADF) becomes markdown, plain text stays as written, options show their
 * values, dates their ISO date, URLs a link, users their display name and
 * numbers their digits. Any other type shows its raw value as text and is
 * reported through `unsupportedType`. An absent value is empty text.
 */
export class SchemaMappedFieldTextRenderer implements MappedFieldTextRenderer {
  private readonly converter: MarkdownAdfConverter = markdownAdfConverter;

  render(field: JiraField, value: unknown): MappedFieldText {
    if (value === null || value === undefined) return { text: "" };

    const { type, items, custom } = field.schema;
    const richText = this.richTextContent(value);
    if (richText !== undefined) return { text: this.converter.toMarkdown(richText).trim() };

    const supported = this.supportedText(type, items, custom, value);
    if (supported !== undefined) return { text: supported };

    const label = custom ?? (items === undefined ? type : `${type ?? "unknown"} of ${items}`) ?? "unknown";
    return { text: this.rawText(value), unsupportedType: label };
  }

  private supportedText(
    type: string | undefined,
    items: string | undefined,
    custom: string | undefined,
    value: unknown,
  ): string | undefined {
    if (type === "string" && typeof value === "string") {
      return custom === urlFieldType ? `[${value}](${value})` : value;
    }
    if (type === "option") return this.optionValue(value);
    if (type === "array" && items === "option" && Array.isArray(value)) {
      const values = value.map((entry: unknown) => this.optionValue(entry));
      return values.every((entry) => entry !== undefined) ? values.join(", ") : undefined;
    }
    if ((type === "date" || type === "datetime") && typeof value === "string") return value.slice(0, 10);
    if (type === "user") return this.propertyText(value, "displayName");
    if (type === "number" && typeof value === "number") return String(value);

    return undefined;
  }

  private richTextContent(value: unknown): AdfNode[] | undefined {
    if (typeof value !== "object" || value === null) return undefined;
    if (!("type" in value) || value.type !== "doc") return undefined;
    if (!("content" in value) || !Array.isArray(value.content)) return undefined;

    return value.content.filter(
      (node: unknown): node is AdfNode =>
        typeof node === "object" && node !== null && "type" in node && typeof node.type === "string",
    );
  }

  private optionValue(value: unknown): string | undefined {
    return this.propertyText(value, "value");
  }

  private propertyText(value: unknown, property: string): string | undefined {
    if (typeof value !== "object" || value === null || !(property in value)) return undefined;
    const text: unknown = Reflect.get(value, property);

    return typeof text === "string" ? text : undefined;
  }

  private rawText(value: unknown): string {
    return typeof value === "string" ? value : JSON.stringify(value);
  }
}

export const mappedFieldTextRenderer: MappedFieldTextRenderer = new SchemaMappedFieldTextRenderer();
