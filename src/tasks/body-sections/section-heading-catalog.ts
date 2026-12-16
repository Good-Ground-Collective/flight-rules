import { sectionFields, type SectionKey } from "./body-sections.js";

export interface SectionHeading {
  slug: string;
  heading: string;
  block: "heading" | "details";
}

export interface SectionHeadingCatalog {
  forSlug(slug: string): SectionHeading;
  forHeadingText(text: string): SectionHeading | undefined;
}

const headingBySectionKey = {
  problemStatement: { heading: "Problem Statement", block: "heading" },
  solution: { heading: "Solution", block: "heading" },
  acceptanceCriteria: { heading: "Acceptance Criteria", block: "heading" },
  technicalWriteup: { heading: "High-level technical writeup", block: "heading" },
  guidedWalkthrough: { heading: "Guided Walkthrough", block: "details" },
  symptom: { heading: "Symptom", block: "heading" },
  environment: { heading: "Environment", block: "heading" },
  stepsToReproduce: { heading: "Steps To Reproduce", block: "heading" },
  expectedVsActual: { heading: "Expected vs Actual", block: "heading" },
  rootCause: { heading: "Root Cause", block: "heading" },
  fixedWhen: { heading: "Fixed When", block: "heading" },
  evidence: { heading: "Evidence", block: "heading" },
  reproductionNotes: { heading: "Reproduction Notes", block: "details" },
} satisfies Record<SectionKey, Omit<SectionHeading, "slug">>;

/**
 * The heading each section carries in the layered body and bug report formats,
 * and whether the format writes it as a level-2 heading or a collapsed
 * `<details>` block. Headings match case-insensitively, as the section reader
 * does.
 */
export class FormatSectionHeadingCatalog implements SectionHeadingCatalog {
  forSlug(slug: string): SectionHeading {
    const key = sectionFields[slug];
    if (key === undefined) {
      throw new Error(`unknown section "${slug}" — expected one of: ${Object.keys(sectionFields).join(", ")}`);
    }

    return { slug, ...headingBySectionKey[key] };
  }

  forHeadingText(text: string): SectionHeading | undefined {
    const wanted = text.trim().toLowerCase();
    const slug = Object.keys(sectionFields).find(
      (candidate) => this.forSlug(candidate).heading.toLowerCase() === wanted,
    );

    return slug === undefined ? undefined : this.forSlug(slug);
  }
}

export const sectionHeadingCatalog: SectionHeadingCatalog = new FormatSectionHeadingCatalog();
