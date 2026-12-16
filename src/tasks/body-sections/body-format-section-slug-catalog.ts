import { sectionFields, type BodyFormat, type SectionKey } from "./body-sections.js";

const formatBySectionKey = {
  problemStatement: "layered-body",
  solution: "layered-body",
  acceptanceCriteria: "layered-body",
  technicalWriteup: "layered-body",
  guidedWalkthrough: "layered-body",
  symptom: "bug-report",
  environment: "bug-report",
  stepsToReproduce: "bug-report",
  expectedVsActual: "bug-report",
  rootCause: "bug-report",
  fixedWhen: "bug-report",
  evidence: "bug-report",
  reproductionNotes: "bug-report",
} satisfies Record<SectionKey, BodyFormat>;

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
export class BodyFormatSectionSlugCatalog implements SectionSlugCatalog {
  formats(): BodyFormat[] {
    return [...new Set(Object.values(formatBySectionKey))];
  }

  all(): string[] {
    return Object.keys(sectionFields);
  }

  forFormat(format: BodyFormat): string[] {
    return Object.entries(sectionFields)
      .filter(([, key]) => formatBySectionKey[key] === format)
      .map(([slug]) => slug);
  }
}

export const sectionSlugCatalog: SectionSlugCatalog = new BodyFormatSectionSlugCatalog();
