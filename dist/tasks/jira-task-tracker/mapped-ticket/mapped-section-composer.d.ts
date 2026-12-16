import type { SectionField } from "../../ticket-shape/ticket-shape.schema.js";
import type { JiraField } from "../jira-field-resolver.js";
export interface MappedSectionsInput {
    sections: Record<string, SectionField>;
    fields: ReadonlyMap<string, JiraField>;
    values: Readonly<Record<string, unknown>>;
}
export interface MappedSections {
    sections: Record<string, string>;
    warnings: string[];
}
export interface MappedSectionComposer {
    compose(input: MappedSectionsInput): MappedSections;
}
/**
 * Builds each mapped section's markdown from its field values. A section on
 * one field is that field's text. A section on several fields is a list of
 * `**Label:** text` paragraphs in the mapping's order, with empty fields left
 * out. A field that does not match exactly one Jira field is reported in a warning and left out;
 * a section whose every field is gone is not composed at all, so the ticket's
 * description keeps supplying it. A field of a type with no text rendering is
 * reported once, by name and type.
 */
export declare class LabelledMappedSectionComposer implements MappedSectionComposer {
    private readonly renderer;
    compose(input: MappedSectionsInput): MappedSections;
    private entriesOf;
    private labelled;
    private warnOnce;
}
export declare const mappedSectionComposer: MappedSectionComposer;
