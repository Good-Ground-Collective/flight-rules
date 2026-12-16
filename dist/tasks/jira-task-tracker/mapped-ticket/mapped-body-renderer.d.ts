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
export declare class MarkdownMappedBodyRenderer implements MappedBodyRenderer {
    private readonly splitter;
    render(input: MappedBodyInput): string;
    /** One mapped section exactly as {@link render} places it in a body, heading included. */
    renderSection(slug: string, text: string): string;
    /** Text before the first section has no heading of its own, so it must not trail a mapped section. */
    private startsOwnBlock;
}
export declare const mappedBodyRenderer: MappedBodyRenderer;
