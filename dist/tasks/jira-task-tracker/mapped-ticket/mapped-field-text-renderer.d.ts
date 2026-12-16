import type { JiraField } from "../jira-field-resolver.js";
export interface MappedFieldText {
    text: string;
    unsupportedType?: string;
}
export interface MappedFieldTextRenderer {
    render(field: JiraField, value: unknown): MappedFieldText;
}
/**
 * Turns one Jira field value into the markdown text a ticket section carries,
 * reading the field's schema rather than guessing from the value: rich text
 * (ADF) becomes markdown, plain text stays as written, options show their
 * values, dates their ISO date, URLs a link, users their display name and
 * numbers their digits. Any other type shows its raw value as text and is
 * reported through `unsupportedType`. An absent value, or an empty list, is empty text. Headings in rich-text and
 * plain-text content are lowered so none starts a section.
 */
export declare class SchemaMappedFieldTextRenderer implements MappedFieldTextRenderer {
    private readonly converter;
    render(field: JiraField, value: unknown): MappedFieldText;
    /**
     * Shifts the headings of rich-text and plain-text content down so none is at
     * level 1 or 2 (those start sections of the assembled body), keeping their
     * relative order and capping at level 6. Code fences are left alone.
     */
    private lowerHeadings;
    /** The heading match of each line, or undefined for lines that are not headings or sit inside a code fence. */
    private headingMarks;
    private supportedText;
    private richTextContent;
    private optionValue;
    private propertyText;
    private rawText;
}
export declare const mappedFieldTextRenderer: MappedFieldTextRenderer;
