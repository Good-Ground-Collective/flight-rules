import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "agents", "code-implementation.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("code-implementation gates", () => {
  it("runs the gates it is given before the first edit", () => {
    expect(text).toContain("Run each gate you were given before your first edit");
  });
});

describe("code-implementation lessons", () => {
  it("lists optional lessons in its output YAML and says what makes one", () => {
    expect(text).toContain("lessons:");
    expect(text).toContain("note: <a fact a later session would want>");
    expect(text).toContain("usefulWhen:");
    expect(text).toContain("a fact a later session on the same work would want and can't see in the code or the tracker");
    expect(text).toContain("a lesson over these limits, or a sixth lesson, makes the whole report invalid");
  });
});

describe("code-implementation issues", () => {
  it("lists issues beside every lessons block and says what belongs there", () => {
    const raw = readFileSync(join(root, "agents", "code-implementation.md"), "utf8");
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
