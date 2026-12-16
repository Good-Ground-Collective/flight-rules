import type { JiraField } from "../jira-field-resolver.js";
export interface MappedFieldSchemaLabeler {
    labelOf(schema: JiraField["schema"]): string;
}
/** Names a field's schema for messages: its custom type, else its type (or `type of items`), else unknown. */
export declare class SchemaMappedFieldSchemaLabeler implements MappedFieldSchemaLabeler {
    labelOf(schema: JiraField["schema"]): string;
}
export declare const mappedFieldSchemaLabeler: MappedFieldSchemaLabeler;
