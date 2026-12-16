import { sectionFields } from "../../body-sections/body-sections.js";
import { sectionHeadingCatalog } from "../../body-sections/section-heading-catalog.js";
import { descriptionBlockSplitter, type DescriptionBlockSplitter } from "./description-block-splitter.js";

export interface MappedBodyInput {
  sections: Readonly<Record<string, string>>;
  description: string;
}

export interface MappedBodyRenderer {
  render(input: MappedBodyInput): string;
  renderSection(slug: string, text: string): string;
}

/**
 * Assembles a ticket body in the flight-rules format: every mapped section
 * under its usual heading, in the order the formats list their sections, then
 * every part of the description that no mapped section replaces. A mapped
 * section replaces the description's section of the same name. Text before
 * the description's first section is placed ahead of the mapped sections, so
 * it never trails one; sections the mapping does not name stay as written.
 */
export class MarkdownMappedBodyRenderer implements MappedBodyRenderer {
  private readonly splitter: DescriptionBlockSplitter = descriptionBlockSplitter;

  render(input: MappedBodyInput): string {
    const mapped = Object.keys(sectionFields)
      .filter((slug) => input.sections[slug] !== undefined)
      .map((slug) => this.renderSection(slug, input.sections[slug] ?? ""));
    const blocks = this.splitter
      .split(input.description)
      .filter((block) => block.slug === undefined || input.sections[block.slug] === undefined);
    const intro = blocks.filter((block) => block.slug === undefined && !this.startsOwnBlock(block.markdown));
    const rest = blocks.filter((block) => !intro.includes(block));

    return [...intro, ...mapped.map((markdown) => ({ markdown })), ...rest]
      .map((block) => block.markdown)
      .filter((markdown) => markdown.length > 0)
      .join("\n\n");
  }

  /** One mapped section exactly as {@link render} places it in a body, heading included. */
  renderSection(slug: string, text: string): string {
    const { heading, block } = sectionHeadingCatalog.forSlug(slug);
    if (block === "details") {
      return `<details><summary>${heading}</summary>\n\n${text}${text.length > 0 ? "\n\n" : ""}</details>`;
    }

    return text.length > 0 ? `## ${heading}\n\n${text}` : `## ${heading}`;
  }

  /** Text before the first section has no heading of its own, so it must not trail a mapped section. */
  private startsOwnBlock(markdown: string): boolean {
    return /^(##\s|<details)/i.test(markdown);
  }
}

export const mappedBodyRenderer: MappedBodyRenderer = new MarkdownMappedBodyRenderer();
