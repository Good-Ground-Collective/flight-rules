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
export declare class SectionDescriptionFallback implements DescriptionFallback {
    private readonly splitter;
    choose(composed: Readonly<Record<string, string>>, description: string): SourcedSections;
    /** Puts the original description's blocks for the hidden sections back, each after the block it used to follow. */
    restore(written: string, original: string, hidden: readonly string[]): string;
    private positionAfter;
    private describedSections;
}
export declare const descriptionFallback: DescriptionFallback;
