import type { JiraField } from "../jira-field-resolver.js";
import { type MediaLookup } from "../markdown-adf.js";
export interface EncodedFieldValue {
    value: unknown;
}
export interface MappedFieldValueEncoder {
    /** Whether flight-rules writes this kind of field at all. */
    writes(field: JiraField): boolean;
    encode(field: JiraField, text: string, media?: MediaLookup): EncodedFieldValue | undefined;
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
    writes(field: JiraField): boolean;
    encode(field: JiraField, text: string, media?: MediaLookup): EncodedFieldValue | undefined;
    describeUnwritable(field: JiraField): string;
    private kindOf;
}
export declare const mappedFieldValueEncoder: MappedFieldValueEncoder;
