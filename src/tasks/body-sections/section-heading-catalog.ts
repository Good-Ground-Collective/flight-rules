import { sectionFields } from "./body-sections.js";

export interface SectionHeading {
  slug: string;
  heading: string;
  block: "heading" | "details";
}

export interface SectionHeadingCatalog {
  forSlug(slug: string): SectionHeading;
  forHeadingText(text: string): SectionHeading | undefined;
}

const headingBySlug: Record<string, Omit<SectionHeading, "slug">> = {
  "problem-statement": { heading: "Problem Statement", block: "heading" },
  solution: { heading: "Solution", block: "heading" },
  "acceptance-criteria": { heading: "Acceptance Criteria", block: "heading" },
  "technical-writeup": { heading: "High-level technical writeup", block: "heading" },
  "guided-walkthrough": { heading: "Guided Walkthrough", block: "details" },
  symptom: { heading: "Symptom", block: "heading" },
  environment: { heading: "Environment", block: "heading" },
  "steps-to-reproduce": { heading: "Steps To Reproduce", block: "heading" },
  "expected-vs-actual": { heading: "Expected vs Actual", block: "heading" },
  "root-cause": { heading: "Root Cause", block: "heading" },
  "fixed-when": { heading: "Fixed When", block: "heading" },
  evidence: { heading: "Evidence", block: "heading" },
  "reproduction-notes": { heading: "Reproduction Notes", block: "details" },
};

/**
 * The heading each section carries in the layered body and bug report formats,
 * and whether the format writes it as a level-2 heading or a collapsed
 * `<details>` block. Headings match case-insensitively, as the section reader
 * does.
 */
export class FormatSectionHeadingCatalog implements SectionHeadingCatalog {
  forSlug(slug: string): SectionHeading {
    const found = headingBySlug[slug];
    if (found === undefined) {
      throw new Error(`unknown section "${slug}" — expected one of: ${Object.keys(sectionFields).join(", ")}`);
    }

    return { slug, ...found };
  }

  forHeadingText(text: string): SectionHeading | undefined {
    const wanted = text.trim().toLowerCase();
    const slug = Object.keys(headingBySlug).find(
      (candidate) => headingBySlug[candidate]?.heading.toLowerCase() === wanted,
    );

    return slug === undefined ? undefined : this.forSlug(slug);
  }
}

export const sectionHeadingCatalog: SectionHeadingCatalog = new FormatSectionHeadingCatalog();
