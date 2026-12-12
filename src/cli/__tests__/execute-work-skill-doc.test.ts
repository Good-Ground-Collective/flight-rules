import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "execute-work", "SKILL.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("execute-work repository gates", () => {
  it("resolves gates by script, then workflow step, then default config", () => {
    expect(text).toContain("#### Repository gates");
    expect(text).toContain("A `package.json` script");
    expect(text).toContain("The lint or typecheck step in `.github/workflows/*.yml`");
    expect(text).toContain("`go vet ./...`");
  });

  it("words one criterion per gate with the pinned base", () => {
    expect(text).toContain(
      "[gate:<name>] <command> introduces no new failures versus origin/<base> at <sha>",
    );
  });

  it("pins the base at the merge base with a shallow fallback", () => {
    expect(text).toContain("`git merge-base HEAD origin/<base>`");
    expect(text).toContain("`fetch --unshallow origin`");
    expect(text).toContain(
      "pin `git rev-parse origin/<base>` instead and report that fallback in step 9",
    );
  });

  it("gives a ticket that adds tests gates", () => {
    expect(text).toContain("counts as changing code and gets gates");
    expect(text).toContain("Only a ticket expected to change no code files has none");
  });

  it("treats an UNVERIFIABLE gate as an environment gap", () => {
    expect(text).toContain("is an environment gap");
  });
});
