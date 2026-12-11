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
