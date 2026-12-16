export interface SectionHeading {
    slug: string;
    heading: string;
    block: "heading" | "details";
}
export interface SectionHeadingCatalog {
    forSlug(slug: string): SectionHeading;
    forHeadingText(text: string): SectionHeading | undefined;
}
/**
 * The heading each section carries in the layered body and bug report formats,
 * and whether the format writes it as a level-2 heading or a collapsed
 * `<details>` block. Headings match case-insensitively, as the section reader
 * does.
 */
export declare class FormatSectionHeadingCatalog implements SectionHeadingCatalog {
    forSlug(slug: string): SectionHeading;
    forHeadingText(text: string): SectionHeading | undefined;
}
export declare const sectionHeadingCatalog: SectionHeadingCatalog;
