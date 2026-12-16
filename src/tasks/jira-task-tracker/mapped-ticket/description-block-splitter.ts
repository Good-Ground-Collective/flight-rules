import { sectionHeadingCatalog } from "../../body-sections/section-heading-catalog.js";

export interface DescriptionBlock {
  slug: string | undefined;
  markdown: string;
}

export interface DescriptionBlockSplitter {
  split(markdown: string): DescriptionBlock[];
}

const levelTwoHeading = /^##\s+(.+?)\s*#*\s*$/;
const detailsSummary = /^<details>\s*(?:<summary>(.*?)<\/summary>)?/i;
const summaryLine = /^\s*<summary>(.*?)<\/summary>/i;
const fenceStart = /^\s*(```|~~~)/;

/**
 * Cuts a ticket description into the blocks the flight-rules formats are made
 * of: text before the first section, each level-2 section, and each top-level
 * `<details>` block. A block knows which section it is when its heading or
 * summary names one; any other block has no slug. Headings inside code fences
 * or inside a `<details>` block never start a block.
 */
export class MarkdownDescriptionBlockSplitter implements DescriptionBlockSplitter {
  split(markdown: string): DescriptionBlock[] {
    const lines = markdown.replaceAll("\r\n", "\n").split("\n");
    const blocks: { slug: string | undefined; lines: string[] }[] = [{ slug: undefined, lines: [] }];
    let fence: string | undefined;
    let detailsDepth = 0;

    lines.forEach((line, index) => {
      const marker = fenceStart.exec(line)?.[1];
      if (marker !== undefined) fence = fence === undefined ? marker : fence === marker ? undefined : fence;

      if (fence === undefined && marker === undefined && detailsDepth === 0) {
        const opening = this.openingSlug(line, lines[index + 1]);
        if (opening.starts) blocks.push({ slug: opening.slug, lines: [] });
      }

      blocks[blocks.length - 1]?.lines.push(line);
      if (fence === undefined) detailsDepth = this.nextDetailsDepth(detailsDepth, line);
    });

    return blocks
      .map((block) => ({ slug: block.slug, markdown: block.lines.join("\n").trim() }))
      .filter((block) => block.markdown.length > 0);
  }

  private openingSlug(line: string, next: string | undefined): { starts: boolean; slug?: string | undefined } {
    const heading = levelTwoHeading.exec(line)?.[1];
    if (heading !== undefined) return { starts: true, slug: sectionHeadingCatalog.forHeadingText(heading)?.slug };

    const details = detailsSummary.exec(line);
    if (details === null) return { starts: false };

    const summary = details[1] ?? (next === undefined ? undefined : summaryLine.exec(next)?.[1]);
    return { starts: true, slug: summary === undefined ? undefined : sectionHeadingCatalog.forHeadingText(summary)?.slug };
  }

  private nextDetailsDepth(depth: number, line: string): number {
    const opened = (line.match(/<details[\s>]/gi) ?? []).length;
    const closed = (line.match(/<\/details>/gi) ?? []).length;

    return Math.max(0, depth + opened - closed);
  }
}

export const descriptionBlockSplitter: DescriptionBlockSplitter = new MarkdownDescriptionBlockSplitter();
