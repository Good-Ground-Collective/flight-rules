import { describe, expect, it } from "vitest";
import { descriptionBlockSplitter } from "../description-block-splitter.js";

describe("MarkdownDescriptionBlockSplitter", () => {
  it("names each level-2 section and keeps text before the first heading as an unnamed block", () => {
    const blocks = descriptionBlockSplitter.split(
      "Intro line\n\n## Problem Statement\n\nWhy.\n\n## Release notes\n\nNone.\n\n## Solution\n\nHow.",
    );

    expect(blocks).toEqual([
      { slug: undefined, markdown: "Intro line" },
      { slug: "problem-statement", markdown: "## Problem Statement\n\nWhy." },
      { slug: undefined, markdown: "## Release notes\n\nNone." },
      { slug: "solution", markdown: "## Solution\n\nHow." },
    ]);
  });

  it("names a details block by its summary, on the same line or the next", () => {
    const blocks = descriptionBlockSplitter.split(
      "<details><summary>Guided Walkthrough</summary>\n\n## Not a section\n\n</details>\n\n<details>\n<summary>Reproduction Notes</summary>\n\nnotes\n\n</details>",
    );

    expect(blocks.map((block) => block.slug)).toEqual(["guided-walkthrough", "reproduction-notes"]);
    expect(blocks[0]?.markdown).toContain("## Not a section");
  });

  it("does not start a block at a heading inside a code fence", () => {
    const blocks = descriptionBlockSplitter.split("## Solution\n\n```md\n## Symptom\n```\n");

    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.slug).toBe("solution");
  });
});

describe("MarkdownDescriptionBlockSplitter.textOf", () => {
  it.each([
    ["## Symptom", ""],
    ["## Symptom\n\nIt breaks\n\nBadly", "It breaks\n\nBadly"],
    ["<details><summary>Reproduction Notes</summary>\n\ntrace\n\n</details>", "trace"],
  ])("drops the heading or wrapper of %j", (markdown, text) => {
    expect(descriptionBlockSplitter.textOf(markdown)).toBe(text);
  });
});
