import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "agents", "research-agent.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("research-agent deep depth", () => {
  it("reports exact commands, package names and module paths", () => {
    expect(text).toContain("report runnable commands, package names and module paths exactly");
  });
});

describe("research-agent lessons", () => {
  it("lists optional lessons in its output YAML and says what makes one", () => {
    expect(text).toContain("lessons:");
    expect(text).toContain("note: <a fact a later session would want>");
    expect(text).toContain("usefulWhen:");
    expect(text).toContain("a fact a later session on the same work would want and can't see in the code or the tracker");
    expect(text).toContain("a lesson over these limits, or a sixth lesson, makes the whole report invalid");
  });
});
