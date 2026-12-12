import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "remediate-review", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("remediate-review repository gates", () => {
  it("pins the gate base at the merge base", () => {
    expect(text).toContain("`git merge-base HEAD origin/<base>`");
    expect(text).toContain("pin `git rev-parse origin/<base>` and report the fallback in step 8");
  });

  it("carries the gates in the dispatch brief", () => {
    expect(text).toContain("It also gets the repository gates and the PR's changed paths");
  });
});
