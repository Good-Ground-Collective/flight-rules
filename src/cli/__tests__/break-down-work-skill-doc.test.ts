import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "break-down-work", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("break-down-work walkthrough command checks", () => {
  it("checks walkthrough commands against the default branch", () => {
    expect(text).toContain("Check every walkthrough command against the default branch");
    expect(text).toContain("git show origin/HEAD:<dir>/go.mod");
  });

  it("sends the commands brief as deep and internal, on top of the other briefs", () => {
    expect(text).toContain("itself sent with `depth: deep` and `mode: internal`");
    expect(text).toContain("in addition to the one or two other cross-cutting briefs");
  });
});
