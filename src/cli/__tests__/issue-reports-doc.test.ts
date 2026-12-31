import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import { createDocCommand } from "../../bundled-docs/commands/doc/command.js";
import { FileDocResolver } from "../../bundled-docs/doc-resolver/doc-resolver.js";

const root = join(import.meta.dirname, "..", "..", "..");
const doc = readFileSync(join(root, "docs", "issue-reports.md"), "utf8").replace(/\s+/g, " ");

describe("issue reports doc", () => {
  afterEach(() => vi.restoreAllMocks());

  it("flight-rules doc issue-reports prints the doc", async () => {
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const resolver = new FileDocResolver({ docsDir: join(root, "docs") });
    await createDocCommand({ getResolver: () => resolver }).parseAsync(["issue-reports"], {
      from: "user",
    });
    const printed = output.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(printed).toContain("# Issue reports");
  });

  it("says when to report", () => {
    expect(doc).toContain("cost real time or would trip the next agent");
    expect(doc).toContain("A report never blocks");
  });

  it("says how to find the tool and what to report without it", () => {
    expect(doc).toContain("a tool named `report_issue`, listed or loadable");
    expect(doc).toContain("`not reported: no report_issue tool`");
    expect(doc).not.toMatch(/mcp__|__report_issue/);
  });

  it("says how a report differs from a remembered note", () => {
    expect(doc).toContain("## How this differs from remember");
  });

  it("never names a host", () => {
    expect(doc).not.toMatch(/dash|claude|codex/i);
  });
});
