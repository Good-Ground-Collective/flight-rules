import type { AdfNode } from "../adf.js";
import type { JiraField } from "../jira-field-resolver.js";
import { mappedFieldSchemaLabeler } from "./mapped-field-schema-labeler.js";
import { markdownAdfConverter, type MarkdownAdfConverter } from "../markdown-adf.js";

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
 * reported through `unsupportedType`. An absent value, or an empty list, is empty text. Headings in rich-text and
 * plain-text content are lowered so none starts a section.
 */
export class SchemaMappedFieldTextRenderer implements MappedFieldTextRenderer {
  private readonly converter: MarkdownAdfConverter = markdownAdfConverter;

  render(field: JiraField, value: unknown): MappedFieldText {
    if (value === null || value === undefined) return { text: "" };
    if (Array.isArray(value) && value.length === 0) return { text: "" };

    const { type, items, custom } = field.schema;
    const richText = this.richTextContent(value);
    if (richText !== undefined) return { text: this.lowerHeadings(this.converter.toMarkdown(richText).trim()) };

    const supported = this.supportedText(type, items, custom, value);
    if (supported !== undefined) {
      const plain = type === "string" && custom !== urlFieldType;
      return { text: plain ? this.lowerHeadings(supported) : supported };
    }

    return { text: this.rawText(value), unsupportedType: mappedFieldSchemaLabeler.labelOf(field.schema) };
  }

  /**
   * Shifts the headings of rich-text and plain-text content down so none is at
   * level 1 or 2 (those start sections of the assembled body), keeping their
   * relative order and capping at level 6. Code fences are left alone.
   */
  private lowerHeadings(markdown: string): string {
    const lines = markdown.split("\n");
    const marks = this.headingMarks(lines);
    const levels = marks.flatMap((heading) => (heading === undefined ? [] : [heading[2]?.length ?? 1]));
    const shift = levels.length === 0 ? 0 : Math.max(0, 3 - Math.min(...levels));
    if (shift === 0) return markdown;

    return lines
      .map((line, index) => {
        const heading = marks[index];
        if (heading === undefined) return line;
        const level = Math.min(6, (heading[2]?.length ?? 1) + shift);

        return `${heading[1] ?? ""}${"#".repeat(level)}${line.slice(heading[0].length)}`;
      })
      .join("\n");
  }

  /** The heading match of each line, or undefined for lines that are not headings or sit inside a code fence. */
  private headingMarks(lines: string[]): (RegExpExecArray | undefined)[] {
    let fence: string | undefined;

    return lines.map((line) => {
      const fenceMark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fenceMark !== undefined) {
        if (fence === undefined) fence = fenceMark[0];
        else if (fenceMark[0] === fence) fence = undefined;
        return undefined;
      }
      if (fence !== undefined) return undefined;

      return /^( {0,3})(#{1,6})(?=\s|$)/.exec(line) ?? undefined;
    });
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
