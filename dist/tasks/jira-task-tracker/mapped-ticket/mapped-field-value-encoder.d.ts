import type { JiraField } from "../jira-field-resolver.js";
export interface EncodedFieldValue {
    value: unknown;
}
export interface MappedFieldValueEncoder {
    encode(field: JiraField, text: string): EncodedFieldValue | undefined;
    describeUnwritable(field: JiraField): string;
}
/**
 * Turns section text into the value a Jira text field accepts, reading the
 * field's schema: a multi-line text field takes an Atlassian document, a
 * single-line one takes a string. Every other kind of field (options, dates,
 * links, users, numbers, read-only fields) is not text flight-rules writes,
 * so it encodes to nothing. Empty text clears the field.
 */
export declare class SchemaMappedFieldValueEncoder implements MappedFieldValueEncoder {
    private readonly converter;
    encode(field: JiraField, text: string): EncodedFieldValue | undefined;
    describeUnwritable(field: JiraField): string;
    private kindOf;
}
export declare const mappedFieldValueEncoder: MappedFieldValueEncoder;
