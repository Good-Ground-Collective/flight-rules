import { sectionFields } from "../body-sections/body-sections.js";
import { sectionHeadingCatalog } from "../body-sections/section-heading-catalog.js";
import { descriptionBlockSplitter, type DescriptionBlockSplitter } from "./description-block-splitter.js";

export interface MappedBodyInput {
  sections: Readonly<Record<string, string>>;
  description: string;
}

export interface MappedBodyRenderer {
  render(input: MappedBodyInput): string;
}

/**
 * Assembles a ticket body in the flight-rules format: every mapped section
 * under its usual heading, in the order the formats list their sections, then
 * every part of the description that no mapped section replaces. A mapped
 * section replaces the description's section of the same name; text without a
 * section, and sections the mapping does not name, stay as written.
 */
export class MarkdownMappedBodyRenderer implements MappedBodyRenderer {
  private readonly splitter: DescriptionBlockSplitter = descriptionBlockSplitter;

  render(input: MappedBodyInput): string {
    const mapped = Object.keys(sectionFields)
      .filter((slug) => input.sections[slug] !== undefined)
      .map((slug) => this.section(slug, input.sections[slug] ?? ""));
    const kept = this.splitter
      .split(input.description)
      .filter((block) => block.slug === undefined || input.sections[block.slug] === undefined)
      .map((block) => block.markdown);

    return [...mapped, ...kept].join("\n\n");
  }

  private section(slug: string, text: string): string {
    const { heading, block } = sectionHeadingCatalog.forSlug(slug);
    if (block === "details") {
      return `<details><summary>${heading}</summary>\n\n${text}${text.length > 0 ? "\n\n" : ""}</details>`;
    }

    return text.length > 0 ? `## ${heading}\n\n${text}` : `## ${heading}`;
  }
}

export const mappedBodyRenderer: MappedBodyRenderer = new MarkdownMappedBodyRenderer();
