import { sectionHeadingCatalog } from "../../body-sections/section-heading-catalog.js";
import { descriptionBlockSplitter, type DescriptionBlock, type DescriptionBlockSplitter } from "./description-block-splitter.js";

export interface SourcedSections {
  /** The sections that come from their mapped fields. A section the description supplies is absent. */
  sections: Record<string, string>;
  /** Sections whose fields hold text while the description has text of its own under the same heading. */
  hidden: string[];
  warnings: string[];
}

export interface DescriptionFallback {
  choose(composed: Readonly<Record<string, string>>, description: string): SourcedSections;
  restore(written: string, original: string, hidden: readonly string[]): string;
}

/**
 * Decides, section by section, whether a mapped section comes from its fields
 * or from the description. The fields win when any of them holds text; when
 * they are all empty the description's section of the same name is used, and
 * the section is treated as unmapped so a write puts it back where it was
 * read. When both hold text the description's copy is hidden from the body,
 * so a write has to put it back with {@link restore}.
 */
export class SectionDescriptionFallback implements DescriptionFallback {
  private readonly splitter: DescriptionBlockSplitter = descriptionBlockSplitter;

  choose(composed: Readonly<Record<string, string>>, description: string): SourcedSections {
    const described = this.describedSections(description);
    const sections: Record<string, string> = {};
    const hidden: string[] = [];
    const warnings: string[] = [];

    for (const [slug, text] of Object.entries(composed)) {
      const copy = described.get(slug);
      if (copy === undefined) {
        sections[slug] = text;
        continue;
      }
      if (text.trim().length === 0) continue;

      sections[slug] = text;
      hidden.push(slug);
      if (copy !== text.trim()) {
        const { heading } = sectionHeadingCatalog.forSlug(slug);
        warnings.push(`Section "${heading}" has different text in its mapped fields and in the description; the fields are shown. Remove the old copy from the description in Jira once it is no longer needed`);
      }
    }

    return { sections, hidden, warnings };
  }

  /** Puts the original description's blocks for the hidden sections back, each after the block it used to follow. */
  restore(written: string, original: string, hidden: readonly string[]): string {
    if (hidden.length === 0) return written;

    const blocks = this.splitter.split(written);
    const originals = this.splitter.split(original);

    originals.forEach((block, index) => {
      if (block.slug === undefined || !hidden.includes(block.slug)) return;

      blocks.splice(this.positionAfter(blocks, originals.slice(0, index)), 0, block);
    });

    return blocks.map((block) => block.markdown).join("\n\n");
  }

  private positionAfter(blocks: readonly DescriptionBlock[], preceding: readonly DescriptionBlock[]): number {
    for (const earlier of preceding.toReversed()) {
      const at = blocks.findLastIndex((block) =>
        earlier.slug === undefined ? block.markdown === earlier.markdown : block.slug === earlier.slug,
      );
      if (at !== -1) return at + 1;
    }

    const opensWithText = blocks[0] !== undefined && !this.splitter.startsSection(blocks[0].markdown);
    return opensWithText ? 1 : 0;
  }

  private describedSections(description: string): Map<string, string> {
    const described = new Map<string, string>();

    for (const block of this.splitter.split(description)) {
      if (block.slug === undefined) continue;

      const text = this.splitter.textOf(block.markdown);
      if (text.length === 0) continue;

      const earlier = described.get(block.slug);
      described.set(block.slug, earlier === undefined ? text : `${earlier}\n\n${text}`);
    }

    return described;
  }
}

export const descriptionFallback: DescriptionFallback = new SectionDescriptionFallback();
