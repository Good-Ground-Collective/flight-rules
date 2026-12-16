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
export declare class MarkdownMappedBodySplitter implements MappedBodySplitter {
    private readonly splitter;
    private readonly renderer;
    split(body: string, mappedSlugs: readonly string[], known?: KnownMappedBody): SplitMappedBody;
    private joined;
    private holdsCollapsible;
    private descriptionBlocksOf;
    private blocksOf;
    private sealUntouchedSections;
    private sealIn;
    private textOf;
}
export declare const mappedBodySplitter: MappedBodySplitter;
