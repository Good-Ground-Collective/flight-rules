import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import { createDocCommand } from "../../bundled-docs/commands/doc/command.js";
import { FileDocResolver } from "../../bundled-docs/doc-resolver/doc-resolver.js";

const root = join(import.meta.dirname, "..", "..", "..");
const doc = readFileSync(
  join(root, "docs", "mission-memory.md"),
  "utf8",
).replace(/\s+/g, " ");

describe("mission memory doc", () => {
  afterEach(() => vi.restoreAllMocks());

  it("flight-rules doc mission-memory prints the doc", async () => {
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const resolver = new FileDocResolver({ docsDir: join(root, "docs") });
    await createDocCommand({ getResolver: () => resolver }).parseAsync(["mission-memory"], {
      from: "user",
    });
    const printed = output.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(printed).toContain("# Mission memory");
    expect(doc).toContain("# Mission memory");
    for (const field of [
      "whereThingsStand",
      "whatBroke",
      "usefulWhen",
      "question",
    ]) {
      expect(doc).toContain(`\`${field}\``);
    }
  });

  it("names the tool as remember", () => {
    expect(doc).toContain("a tool named `remember`");
    expect(doc).not.toMatch(/mcp__|__remember/);
  });

  it("never names a host", () => {
    expect(doc).not.toMatch(/dash|claude|codex/i);
  });

  it("states the 500-character and 3-observation limits", () => {
    expect(doc).toContain("at most 500 characters");
    expect(doc).toContain("at most 3 observations");
  });

  it("says what to report without the tool", () => {
    expect(doc).toContain("`not remembered: no remember tool`");
  });
});
