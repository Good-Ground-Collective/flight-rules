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
