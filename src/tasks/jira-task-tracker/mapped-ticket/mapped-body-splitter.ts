import { descriptionBlockSplitter, type DescriptionBlock, type DescriptionBlockSplitter } from "./description-block-splitter.js";
import { mappedBodyRenderer, type MappedBodyRenderer } from "./mapped-body-renderer.js";

export interface SplitMappedBody {
  sections: Record<string, string>;
  description: string;
}

/** What an existing ticket reads as now: each mapped section's text and the description's markdown. */
export interface KnownMappedBody {
  sections: Readonly<Record<string, string>>;
  description: string;
}

export interface MappedBodySplitter {
  split(body: string, mappedSlugs: readonly string[], known?: KnownMappedBody): SplitMappedBody;
}

interface BodyPiece {
  text: string;
  sealed?: string;
}

interface SplitBlock extends DescriptionBlock {
  sealedText?: string;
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
 *
 * Given what the ticket reads as now, a mapped section whose rendering is in
 * the body untouched is taken as it is, so a collapsible block or an
 * unterminated code fence inside a field cannot pull text out of the section.
 * After an edited section whose field holds a collapsible block, a block with
 * no section of its own that the description does not hold stays in that
 * section.
 */
export class MarkdownMappedBodySplitter implements MappedBodySplitter {
  private readonly splitter: DescriptionBlockSplitter = descriptionBlockSplitter;
  private readonly renderer: MappedBodyRenderer = mappedBodyRenderer;

  split(body: string, mappedSlugs: readonly string[], known?: KnownMappedBody): SplitMappedBody {
    const sections: Record<string, string> = {};
    const description: string[] = [];
    const descriptionBlocks = this.descriptionBlocksOf(known, mappedSlugs);
    let open: string | undefined;

    for (const block of this.blocksOf(body, mappedSlugs, known)) {
      const continues =
        open !== undefined && block.slug === undefined &&
        !block.markdown.startsWith("## ") &&
        this.holdsCollapsible(known, open) && !descriptionBlocks.has(block.markdown);
      if (continues && open !== undefined) {
        sections[open] = this.joined(sections[open], block.markdown);
        continue;
      }

      if (block.slug === undefined || !mappedSlugs.includes(block.slug)) {
        description.push(block.markdown);
        open = undefined;
        continue;
      }

      sections[block.slug] = this.joined(sections[block.slug], block.sealedText ?? this.textOf(block.markdown));
      open = block.slug;
    }

    return { sections, description: description.join("\n\n") };
  }

  private joined(earlier: string | undefined, text: string): string {
    return earlier === undefined || earlier.length === 0 ? text : text.length === 0 ? earlier : `${earlier}\n\n${text}`;
  }

  private holdsCollapsible(known: KnownMappedBody | undefined, slug: string): boolean {
    return /<details/i.test(known?.sections[slug] ?? "");
  }

  private descriptionBlocksOf(known: KnownMappedBody | undefined, mappedSlugs: readonly string[]): Set<string> {
    if (known === undefined) return new Set();

    return new Set(
      this.splitter
        .split(known.description)
        .filter((block) => block.slug === undefined || !mappedSlugs.includes(block.slug))
        .map((block) => block.markdown),
    );
  }

  private blocksOf(body: string, mappedSlugs: readonly string[], known: KnownMappedBody | undefined): SplitBlock[] {
    const normalized = body.replaceAll("\r\n", "\n");
    const pieces = known === undefined ? [{ text: normalized }] : this.sealUntouchedSections(normalized, mappedSlugs, known);

    return pieces.flatMap((piece): SplitBlock[] => {
      if (piece.sealed === undefined) return this.splitter.split(piece.text);

      const slug = piece.sealed;
      return [{ slug, markdown: piece.text, sealedText: known?.sections[slug] ?? "" }];
    });
  }

  private sealUntouchedSections(body: string, mappedSlugs: readonly string[], known: KnownMappedBody): BodyPiece[] {
    let pieces: BodyPiece[] = [{ text: body }];

    for (const slug of mappedSlugs) {
      const text = known.sections[slug];
      if (text === undefined || text.trim().length === 0) continue;

      const rendered = this.renderer.renderSection(slug, text.replaceAll("\r\n", "\n"));
      pieces = pieces.flatMap((piece) => this.sealIn(piece, slug, rendered));
    }

    return pieces;
  }

  private sealIn(piece: BodyPiece, slug: string, rendered: string): BodyPiece[] {
    if (piece.sealed !== undefined) return [piece];

    let from = piece.text.indexOf(rendered);
    while (from !== -1) {
      const end = from + rendered.length;
      const startsBlock = from === 0 || piece.text.slice(from - 2, from) === "\n\n";
      const endsBlock = end === piece.text.length || piece.text.slice(end, end + 2) === "\n\n";
      if (startsBlock && endsBlock) {
        return [{ text: piece.text.slice(0, from) }, { text: rendered, sealed: slug }, { text: piece.text.slice(end) }];
      }
      from = piece.text.indexOf(rendered, from + 1);
    }

    return [piece];
  }

  private textOf(markdown: string): string {
    if (/^<details/i.test(markdown)) return markdown.replace(detailsOpening, "").replace(detailsClosing, "").trim();

    const lineEnd = markdown.indexOf("\n");
    return lineEnd === -1 ? "" : markdown.slice(lineEnd + 1).trim();
  }
}

export const mappedBodySplitter: MappedBodySplitter = new MarkdownMappedBodySplitter();
