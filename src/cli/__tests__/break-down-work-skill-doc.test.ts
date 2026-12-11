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
});
