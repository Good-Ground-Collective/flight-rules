import type { SectionField } from "../../ticket-shape/ticket-shape.schema.js";
export interface MappedSectionReferences {
    referencesOf(mapped: SectionField): string[];
}
/** Lists the Jira fields (ids or names) a mapped section is built from: one for a plain mapping, each value for a typed one. */
export declare class FieldListMappedSectionReferences implements MappedSectionReferences {
    referencesOf(mapped: SectionField): string[];
}
export declare const mappedSectionReferences: MappedSectionReferences;
