import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const source = readFileSync(join(root, "agents", "qa-engineer.md"), "utf8");

describe("qa-engineer lessons", () => {
  it("lists optional lessons in both mode output YAML blocks and says what makes one", () => {
    expect(source.match(/^lessons:$/gm)).toHaveLength(2);
    expect(source.replace(/\s+/g, " ")).toContain(
      "a fact a later session on the same work would want and can't see in the code or the tracker",
    );
    expect(source.replace(/\s+/g, " ")).toContain("a lesson over these limits, or a sixth lesson, makes the whole report invalid");
  });
});
