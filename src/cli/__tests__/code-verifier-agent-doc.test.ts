import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "agents", "code-verifier.md"), "utf8").replace(
  /\s+/g,
  " ",
);

describe("code-verifier gate criteria", () => {
  it("compares a failing gate with a copy of the base outside the repository", () => {
    expect(text).toContain("git archive <sha> | tar -x -C");
    expect(text).toContain("Never use a stash, a checkout or `git worktree`");
  });

  it("never counts a failed base copy as a base failure", () => {
    expect(text).toContain('counts as "cannot run on the base copy"');
  });
});
