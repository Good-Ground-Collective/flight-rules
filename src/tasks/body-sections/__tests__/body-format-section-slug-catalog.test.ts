import { describe, expect, it } from "vitest";
import { BodyFormatSectionSlugCatalog } from "../body-format-section-slug-catalog.js";
import { sectionFields } from "../body-sections.js";

describe("BodyFormatSectionSlugCatalog", () => {
  const catalog = new BodyFormatSectionSlugCatalog();

  it("puts every section slug in exactly one format", () => {
    for (const slug of Object.keys(sectionFields)) {
      const owners = catalog.formats().filter((format) => catalog.forFormat(format).includes(slug));
      expect(owners, slug).toHaveLength(1);
    }
  });

  it("lists exactly the formats the sections are assigned to", () => {
    expect([...catalog.formats()].sort()).toEqual(["bug-report", "layered-body"]);
    for (const format of catalog.formats()) {
      expect(catalog.forFormat(format).length).toBeGreaterThan(0);
    }
  });

  it("covers every slug in all()", () => {
    const covered = catalog.formats().flatMap((format) => catalog.forFormat(format));
    expect([...covered].sort()).toEqual([...catalog.all()].sort());
  });
});
