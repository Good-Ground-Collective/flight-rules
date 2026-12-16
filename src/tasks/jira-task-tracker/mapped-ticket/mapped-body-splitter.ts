import { descriptionBlockSplitter, type DescriptionBlockSplitter } from "./description-block-splitter.js";

export interface SplitMappedBody {
  sections: Record<string, string>;
  description: string;
}

export interface MappedBodySplitter {
  split(body: string, mappedSlugs: readonly string[]): SplitMappedBody;
}

const detailsOpening = /^<details[^>]*>\s*(?:<summary>[\s\S]*?<\/summary>)?/i;
const detailsClosing = /<\/details>\s*$/i;

/**
 * The inverse of {@link MarkdownMappedBodyRenderer}: takes a body as read and
 * separates the text of each mapped section, without its heading, from the
 * rest, which is what the description keeps. Sections the mapping names that
 * the body lacks are absent from the result; a section that appears twice
 * contributes both texts. Text before the first section, the LLM Context
 * block and every unmapped section stay with the description in body order.
 */
export class MarkdownMappedBodySplitter implements MappedBodySplitter {
  private readonly splitter: DescriptionBlockSplitter = descriptionBlockSplitter;

  split(body: string, mappedSlugs: readonly string[]): SplitMappedBody {
    const sections: Record<string, string> = {};
    const description: string[] = [];

    for (const block of this.splitter.split(body)) {
      if (block.slug === undefined || !mappedSlugs.includes(block.slug)) {
        description.push(block.markdown);
        continue;
      }

      const text = this.textOf(block.markdown);
      const earlier = sections[block.slug];
      sections[block.slug] = earlier === undefined || earlier.length === 0 ? text : text.length === 0 ? earlier : `${earlier}\n\n${text}`;
    }

    return { sections, description: description.join("\n\n") };
  }

  private textOf(markdown: string): string {
    if (/^<details/i.test(markdown)) return markdown.replace(detailsOpening, "").replace(detailsClosing, "").trim();

    const lineEnd = markdown.indexOf("\n");
    return lineEnd === -1 ? "" : markdown.slice(lineEnd + 1).trim();
  }
}

export const mappedBodySplitter: MappedBodySplitter = new MarkdownMappedBodySplitter();
