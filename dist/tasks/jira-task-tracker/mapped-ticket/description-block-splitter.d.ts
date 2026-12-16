export interface DescriptionBlock {
    slug: string | undefined;
    markdown: string;
}
export interface DescriptionBlockSplitter {
    split(markdown: string): DescriptionBlock[];
}
/**
 * Cuts a ticket description into the blocks the flight-rules formats are made
 * of: text before the first section, each level-2 section, and each top-level
 * `<details>` block. A block knows which section it is when its heading or
 * summary names one; any other block has no slug. Headings inside code fences
 * or inside a `<details>` block never start a block.
 */
export declare class MarkdownDescriptionBlockSplitter implements DescriptionBlockSplitter {
    split(markdown: string): DescriptionBlock[];
    private openingSlug;
    private nextDetailsDepth;
}
export declare const descriptionBlockSplitter: DescriptionBlockSplitter;
