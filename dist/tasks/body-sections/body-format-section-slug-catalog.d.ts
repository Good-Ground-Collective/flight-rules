import { type BodyFormat } from "./body-sections.js";
export interface SectionSlugCatalog {
    formats(): BodyFormat[];
    all(): string[];
    forFormat(format: BodyFormat): string[];
}
/**
 * The `--section` slugs each body format carries. Slugs come from the same
 * table the section selector reads, so a slug added there is known here; this
 * class only says which format each section belongs to. The formats are the
 * ones the sections are assigned to.
 */
export declare class BodyFormatSectionSlugCatalog implements SectionSlugCatalog {
    formats(): BodyFormat[];
    all(): string[];
    forFormat(format: BodyFormat): string[];
}
export declare const sectionSlugCatalog: SectionSlugCatalog;
