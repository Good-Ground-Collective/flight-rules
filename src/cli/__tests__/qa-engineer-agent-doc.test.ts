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

describe("qa-engineer issues", () => {
  it("lists issues beside every lessons block and says what belongs there", () => {
    const raw = readFileSync(join(root, "agents", "qa-engineer.md"), "utf8");
    const prose = raw.replace(/\s+/g, " ");
    const issueBlocks = raw.match(/^issues:$/gm) ?? [];
    expect(issueBlocks.length).toBeGreaterThan(0);
    expect(issueBlocks).toHaveLength((raw.match(/^lessons:$/gm) ?? []).length);
    expect(prose).toContain(
      "the container, the harness you run in, a plugin or skill, or the repository",
    );
    expect(prose).toContain("Issues are not for blocking problems, acceptance failures, code-review findings, ordinary bugs in the product you are working on, or secrets");
    expect(prose).toContain("a blank or over-long field, an unknown field or a sixth issue makes the whole report invalid");
  });
});
