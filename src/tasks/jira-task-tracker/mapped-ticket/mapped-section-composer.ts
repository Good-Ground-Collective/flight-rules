import type { SectionField } from "../../ticket-shape/ticket-shape.schema.js";
import type { JiraField } from "../jira-field-resolver.js";
import { mappedFieldTextRenderer, type MappedFieldTextRenderer } from "./mapped-field-text-renderer.js";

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
export class LabelledMappedSectionComposer implements MappedSectionComposer {
  private readonly renderer: MappedFieldTextRenderer = mappedFieldTextRenderer;

  compose(input: MappedSectionsInput): MappedSections {
    const sections: Record<string, string> = {};
    const warnings: string[] = [];

    for (const [slug, mapped] of Object.entries(input.sections)) {
      const entries = this.entriesOf(mapped);
      const paragraphs: string[] = [];
      const missing: string[] = [];
      let found = 0;

      for (const { label, reference } of entries) {
        const field = input.fields.get(reference);
        if (field === undefined) {
          missing.push(reference);
          continue;
        }

        found += 1;
        const rendered = this.renderer.render(field, input.values[field.id]);
        if (rendered.unsupportedType !== undefined) {
          this.warnOnce(warnings, `Field "${field.name}" (${field.id}) has unsupported type "${rendered.unsupportedType}"; shown as raw text`);
        }
        if (rendered.text.length === 0) continue;
        paragraphs.push(label === undefined ? rendered.text : this.labelled(label, rendered.text));
      }

      for (const reference of missing) {
        const outcome = found === 0 ? `${slug} is read from the description` : `the field is left out of ${slug}`;
        warnings.push(`Field "${reference}" mapped to ${slug} did not match exactly one Jira field; ${outcome}`);
      }

      if (found > 0) sections[slug] = paragraphs.join("\n\n");
    }

    return { sections, warnings };
  }

  private entriesOf(mapped: SectionField): { label: string | undefined; reference: string }[] {
    if (typeof mapped === "string") return [{ label: undefined, reference: mapped }];

    return Object.entries(mapped).map(([label, reference]) => ({ label, reference }));
  }

  private labelled(label: string, text: string): string {
    const blockStart = /^(\s*([-*+]|\d+[.)])\s|\s*\||\s*(`{3,}|~{3,})|\s*>|\s*#{1,6}(\s|$)|\s*<)/;

    return blockStart.test(text) ? `**${label}:**\n\n${text}` : `**${label}:** ${text}`;
  }

  private warnOnce(warnings: string[], warning: string): void {
    if (!warnings.includes(warning)) warnings.push(warning);
  }
}

export const mappedSectionComposer: MappedSectionComposer = new LabelledMappedSectionComposer();
