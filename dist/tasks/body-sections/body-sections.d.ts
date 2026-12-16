export type BodyFormat = 'layered-body' | 'bug-report';
export type SectionKey = 'problemStatement' | 'solution' | 'acceptanceCriteria' | 'technicalWriteup' | 'guidedWalkthrough' | 'symptom' | 'environment' | 'stepsToReproduce' | 'expectedVsActual' | 'rootCause' | 'fixedWhen' | 'evidence' | 'reproductionNotes';
export interface AcceptanceCriterion {
    text: string;
    done: boolean;
}
export interface SectionSourceInput {
    body: string;
    format?: BodyFormat;
}
export interface BodySections {
    format: BodyFormat;
    problemStatement?: string;
    solution?: string;
    acceptanceCriteria?: string;
    technicalWriteup?: string;
    guidedWalkthrough?: string;
    symptom?: string;
    environment?: string;
    stepsToReproduce?: string;
    expectedVsActual?: string;
    rootCause?: string;
    fixedWhen?: string;
    evidence?: string;
    reproductionNotes?: string;
    acceptanceCriteriaItems: AcceptanceCriterion[];
    fixedWhenItems: AcceptanceCriterion[];
}
export interface SectionReadResult {
    id: string;
    section: string;
    format: BodyFormat;
    markdown: string | null;
    items?: AcceptanceCriterion[];
}
export interface SectionSource {
    read(input: SectionSourceInput): BodySections;
}
/**
 * Reads a body blob into its named prose sections and the two checklists it can
 * carry, through the standards package's body parsers. The format comes from
 * the caller-supplied `format` or, when absent, from the body's first level-2
 * heading outside fences and `<details>` blocks (`## Symptom` means a bug
 * report; anything else, a pull request body included, is read as a layered
 * body). The standards parsers keep the LLM-Context block that GitHub bodies
 * carry, and Jira bodies strip, in its own block, so it never bleeds into a
 * section. The Guided Walkthrough and Reproduction Notes blocks may be
 * hint-only or absent; that is a valid state, not an error. A field-backed
 * source that reads the same sections straight from tracker fields is the
 * planned sibling.
 */
export declare class BlobSectionSource implements SectionSource {
    /** Both details blocks are read in either format, as this reader always has: a Bug-typed ticket written as a layered body keeps its Guided Walkthrough. */
    read(input: SectionSourceInput): BodySections;
    /** A bug report leads with `## Symptom`; every other body, including one with no heading at all, is a layered body. */
    private sniff;
    /** Copies the non-empty prose sections the parser found onto the result; a section the format does not carry stays absent. */
    private withSections;
}
export declare const blobSectionSource: SectionSource;
export interface SectionSelector {
    select(id: string, sections: BodySections, slug: string): SectionReadResult;
}
/** `--section <slug>` → the BodySections key it reads. Each slug is the heading in kebab-case. */
export declare const sectionFields: Record<string, SectionKey>;
/**
 * Turns a read `BodySections` and a `--section` slug into the CLI's section
 * result. `markdown` is null when the detected format does not carry the
 * requested section; the checklist slugs also surface their parsed `items`.
 */
export declare class BodySectionSelector implements SectionSelector {
    select(id: string, sections: BodySections, slug: string): SectionReadResult;
}
export declare const sectionSelector: SectionSelector;
