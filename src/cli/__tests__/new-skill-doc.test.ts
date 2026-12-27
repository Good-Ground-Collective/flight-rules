import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const text = readFileSync(join(root, "skills", "new", "SKILL.md"), "utf8");

describe("new host mark", () => {
  it("passes --sandbox host on initiative writes", () => {
    expect(text).toContain('flight-rules initiative create --title "<title>" --body-file initiative.md --sandbox host');
    expect(text).toContain("flight-rules initiative edit <initiativeId> --sandbox host");
    expect(text).not.toContain("An initiative takes no `--sandbox`");
  });

  it("marks an initiative only when all of its work needs the host", () => {
    expect(text).toContain("mark an initiative only when all of its work needs the host");
  });
});
