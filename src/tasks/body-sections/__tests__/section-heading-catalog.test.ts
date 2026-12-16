import { describe, expect, it } from "vitest";
import { sectionFields } from "../body-sections.js";
import { sectionHeadingCatalog } from "../section-heading-catalog.js";

describe("FormatSectionHeadingCatalog", () => {
  it("resolves every section slug to a heading", () => {
    for (const slug of Object.keys(sectionFields)) {
      expect(() => sectionHeadingCatalog.forSlug(slug), slug).not.toThrow();
      expect(sectionHeadingCatalog.forSlug(slug).slug).toBe(slug);
    }
  });

  it("rejects an unknown slug", () => {
    expect(() => sectionHeadingCatalog.forSlug("nope")).toThrow('unknown section "nope"');
  });

  it("finds a section by its heading text, ignoring case", () => {
    expect(sectionHeadingCatalog.forHeadingText(" expected VS actual ")?.slug).toBe("expected-vs-actual");
    expect(sectionHeadingCatalog.forHeadingText("Notes")).toBeUndefined();
  });
});
