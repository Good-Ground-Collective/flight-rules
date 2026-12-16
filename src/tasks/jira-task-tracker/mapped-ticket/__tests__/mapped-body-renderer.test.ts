import { describe, expect, it } from "vitest";
import { mappedBodyRenderer } from "../mapped-body-renderer.js";

describe("MarkdownMappedBodyRenderer", () => {
  it("puts mapped sections first in format order, then the unmapped description sections", () => {
    const body = mappedBodyRenderer.render({
      sections: { solution: "Mapped solution", "problem-statement": "Mapped problem" },
      description: "## Solution\n\nOld solution\n\n## Acceptance Criteria\n\n- [ ] Done\n\n## Notes\n\nKept",
    });

    expect(body).toBe(
      "## Problem Statement\n\nMapped problem\n\n## Solution\n\nMapped solution\n\n## Acceptance Criteria\n\n- [ ] Done\n\n## Notes\n\nKept",
    );
  });

  it("writes a mapped details section as a details block", () => {
    const body = mappedBodyRenderer.render({ sections: { "reproduction-notes": "curl it" }, description: "" });

    expect(body).toBe("<details><summary>Reproduction Notes</summary>\n\ncurl it\n\n</details>");
  });

  it("writes an empty mapped section as a heading with no content", () => {
    expect(mappedBodyRenderer.render({ sections: { symptom: "" }, description: "" })).toBe("## Symptom");
  });

  it("keeps description text before the first heading out from under a mapped section", () => {
    const body = mappedBodyRenderer.render({
      sections: { symptom: "Mapped" },
      description: "Intro line\n\n## Notes\n\nKept",
    });

    expect(body).not.toContain("## Symptom\n\nMapped\n\nIntro line");
    expect(body.indexOf("Intro line")).toBeLessThan(body.indexOf("## Symptom"));
    expect(body).toContain("## Notes\n\nKept");
  });
});
