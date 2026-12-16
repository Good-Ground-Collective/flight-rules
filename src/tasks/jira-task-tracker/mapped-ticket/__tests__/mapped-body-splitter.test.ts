import { describe, expect, it } from "vitest";
import { mappedBodyRenderer } from "../mapped-body-renderer.js";
import { mappedBodySplitter } from "../mapped-body-splitter.js";

describe("MarkdownMappedBodySplitter", () => {
  it("separates mapped sections, with or without a heading, from the description in body order", () => {
    const body = [
      "Intro text.",
      "## Symptom\n\nIt crashes\n\n### Detail\n\nmore",
      "<details><summary>Guided Walkthrough</summary>\n\n1. step\n\n</details>",
      "## Notes\n\nKept",
    ].join("\n\n");

    const split = mappedBodySplitter.split(body, ["symptom", "guided-walkthrough"]);

    expect(split.sections).toEqual({ symptom: "It crashes\n\n### Detail\n\nmore", "guided-walkthrough": "1. step" });
    expect(split.description).toBe("Intro text.\n\n## Notes\n\nKept");
  });

  it("undoes what the body renderer assembled", () => {
    const sections = { symptom: "It crashes", "guided-walkthrough": "1. step" };
    const description = "Intro text.\n\n## Solution\n\nFix it.";

    const split = mappedBodySplitter.split(mappedBodyRenderer.render({ sections, description }), Object.keys(sections));

    expect(split).toEqual({ sections, description });
  });

  it("reads a heading-only mapped section as empty text, so a later copy supplies the text", () => {
    const split = mappedBodySplitter.split("## Symptom\n\n## Solution\n\nFix\n\n## Symptom\n\nlater", ["symptom"]);

    expect(split.sections).toEqual({ symptom: "later" });
    expect(split.description).toBe("## Solution\n\nFix");
  });

  it("keeps a new level-2 section in the description after an edited section whose field holds a collapsible block", () => {
    const known = {
      sections: { symptom: "<details><summary>More</summary>\n\nold detail\n\n</details>" },
      description: "",
    };
    const body = "## Symptom\n\nEdited symptom\n\n## Notes\n\nNew notes";

    const split = mappedBodySplitter.split(body, ["symptom"], known);

    expect(split.sections).toEqual({ symptom: "Edited symptom" });
    expect(split.description).toBe("## Notes\n\nNew notes");
  });
});
