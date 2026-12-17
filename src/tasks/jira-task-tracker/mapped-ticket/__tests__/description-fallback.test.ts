import { describe, expect, it } from "vitest";
import { descriptionFallback } from "../description-fallback.js";

describe("SectionDescriptionFallback.choose", () => {
  it("leaves a section out when its fields are empty and the description has it", () => {
    const chosen = descriptionFallback.choose({ symptom: " " }, "## Symptom\n\nDescribed");

    expect(chosen).toEqual({ sections: {}, hidden: [], warnings: [] });
  });

  it("hides a description copy behind filled fields and warns only when the texts differ", () => {
    const description = "## Symptom\n\nSame\n\n## Environment\n\nOld";

    const chosen = descriptionFallback.choose({ symptom: "Same", environment: "New" }, description);

    expect(chosen.sections).toEqual({ symptom: "Same", environment: "New" });
    expect(chosen.hidden).toEqual(["symptom", "environment"]);
    expect(chosen.warnings).toHaveLength(1);
    expect(chosen.warnings[0]).toContain('"Environment"');
  });

  it.each(["", "## Symptom", "## Symptom\n\n   \n\n## Notes\n\nkept"])("keeps an empty section when the description has no text for it: %j", (description) => {
    expect(descriptionFallback.choose({ symptom: "" }, description)).toEqual({ sections: { symptom: "" }, hidden: [], warnings: [] });
  });

  it("compares the fields with both texts of a section the description repeats", () => {
    const description = "## Symptom\n\nOne\n\n## Symptom\n\nTwo";

    expect(descriptionFallback.choose({ symptom: "One\n\nTwo" }, description).warnings).toEqual([]);
    expect(descriptionFallback.choose({ symptom: "One" }, description).warnings).toHaveLength(1);
  });
});

describe("SectionDescriptionFallback.restore", () => {
  const original = "Intro\n\n## Symptom\n\nOld\n\n## Solution\n\nFix\n\n## Environment\n\nStaging\n\n## Notes\n\nkept";

  it("returns the written description when nothing is hidden", () => {
    expect(descriptionFallback.restore("as  written\n", original, [])).toBe("as  written\n");
  });

  it("puts several hidden sections back where they were", () => {
    const written = "Intro\n\n## Solution\n\nFix\n\n## Notes\n\nkept";

    expect(descriptionFallback.restore(written, original, ["environment", "symptom"])).toBe(original);
  });

  it("follows a predecessor that was edited or moved", () => {
    const written = "Intro\n\n## Notes\n\nkept\n\n## Solution\n\nNew fix";

    expect(descriptionFallback.restore(written, original, ["environment"])).toBe(`${written}\n\n## Environment\n\nStaging`);
  });

  it("stays after intro text that was edited", () => {
    expect(descriptionFallback.restore("New intro\n\n## Solution\n\nFix", original, ["symptom"])).toBe(
      "New intro\n\n## Symptom\n\nOld\n\n## Solution\n\nFix",
    );
  });

  it("goes to the start when every predecessor was removed", () => {
    expect(descriptionFallback.restore("## Notes\n\nkept", original, ["environment"])).toBe("## Environment\n\nStaging\n\n## Notes\n\nkept");
  });

  it("restores into an empty description", () => {
    expect(descriptionFallback.restore("", original, ["symptom"])).toBe("## Symptom\n\nOld");
  });

  it("restores a collapsible section", () => {
    const notes = "<details><summary>Reproduction Notes</summary>\n\ntrace\n\n</details>";

    expect(descriptionFallback.restore("## Solution\n\nFix", `## Solution\n\nFix\n\n${notes}`, ["reproduction-notes"])).toBe(`## Solution\n\nFix\n\n${notes}`);
  });
});
