import { sectionFields, type BodyFormat, type SectionKey } from "./body-sections.js";

const sectionKeysByFormat: Record<BodyFormat, SectionKey[]> = {
  "layered-body": [
    "problemStatement",
    "solution",
    "acceptanceCriteria",
    "technicalWriteup",
    "guidedWalkthrough",
  ],
  "bug-report": [
    "symptom",
    "environment",
    "stepsToReproduce",
    "expectedVsActual",
    "rootCause",
    "fixedWhen",
    "evidence",
    "reproductionNotes",
  ],
};

export interface SectionSlugCatalog {
  formats(): [BodyFormat, ...BodyFormat[]];
  all(): string[];
  forFormat(format: BodyFormat): string[];
}

/**
 * The `--section` slugs each body format carries. Slugs come from the same
 * table the section selector reads, so a slug added there is known here; this
 * class only says which format each section belongs to.
 */
export class BodyFormatSectionSlugCatalog implements SectionSlugCatalog {
  formats(): [BodyFormat, ...BodyFormat[]] {
    return ["layered-body", "bug-report"];
  }

  all(): string[] {
    return Object.keys(sectionFields);
  }

  forFormat(format: BodyFormat): string[] {
    const keys = sectionKeysByFormat[format];
    return Object.entries(sectionFields)
      .filter(([, key]) => keys.includes(key))
      .map(([slug]) => slug);
  }
}

export const sectionSlugCatalog: SectionSlugCatalog = new BodyFormatSectionSlugCatalog();
