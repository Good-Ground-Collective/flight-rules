import type { JiraField } from "../jira-field-resolver.js";

export interface MappedFieldSchemaLabeler {
  labelOf(schema: JiraField["schema"]): string;
}

/** Names a field's schema for messages: its custom type, else its type (or `type of items`), else unknown. */
export class SchemaMappedFieldSchemaLabeler implements MappedFieldSchemaLabeler {
  labelOf(schema: JiraField["schema"]): string {
    const { type, items, custom } = schema;

    return custom ?? (items === undefined ? type : `${type ?? "unknown"} of ${items}`) ?? "unknown";
  }
}

export const mappedFieldSchemaLabeler: MappedFieldSchemaLabeler = new SchemaMappedFieldSchemaLabeler();
