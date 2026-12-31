import { accessSync, constants, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileDocResolver } from "../../bundled-docs/doc-resolver/doc-resolver.js";
import { agentFrontmatterParser } from "../../agents/agent-frontmatter/agent-frontmatter.js";

const root = join(import.meta.dirname, "..", "..", "..");
const writer = readFileSync(join(root, "agents/tech-writer.md"), "utf8");
const resolver = new FileDocResolver({ docsDir: join(root, "docs") });

describe("read-only tech-writer document handoff", () => {
  it("keeps the writer read-only and free of CLI instructions", () => {
    expect(agentFrontmatterParser.parse(writer).capabilities).toEqual(["read"]);
    expect(writer).not.toMatch(/flight-rules doc/);
    expect(writer).toMatch(/Read both required files in full/);
    expect(writer).toMatch(/Read that file in full before drafting/);
  });

  it.each([
    { skill: "review-prose", heading: "## Step 2: Dispatch the agent", author: false },
    { skill: "execute-work", heading: "**Write the PR body", author: true },
  ])("$skill resolves readable documents before dispatch", ({ skill, heading, author }) => {
    const source = readFileSync(join(root, "skills", skill, "SKILL.md"), "utf8");
    const dispatch = source.slice(source.indexOf(heading));
    const handoff = dispatch.split(author ? "It returns YAML" : "## Step 3")[0] ?? "";
    const ids = [...handoff.matchAll(/^flight-rules doc ([a-z-]+) --path$/gm)]
      .map((match) => match[1]);
    const required = ["prose-charter", "claudeish-tells", "google-style-digest"];
    if (author) required.push("pr-body-format");

    expect(ids.toSorted()).toEqual(required.toSorted());
    for (const id of required) {
      const doc = resolver.resolve(id);
      expect(() => accessSync(doc.path, constants.R_OK)).not.toThrow();
      expect(doc.contents.trim()).not.toBe("");
    }
    expect(handoff).toContain("Pass the printed paths, labelled by document id");
    expect(handoff).toContain("must read the required files in full");
    expect(handoff).toContain("optional digest in full only when needed");
  });
});

describe("tech-writer lessons", () => {
  it("lists optional lessons in each mode's output YAML and says what makes one", () => {
    const text = writer.replace(/\s+/g, " ");
    expect(writer.match(/^lessons:$/gm)).toHaveLength(3);
    expect(text).toContain(
      "a fact a later session on the same work would want and can't see in the code or the tracker",
    );
    expect(text).toContain("a lesson over these limits, or a sixth lesson, makes the whole report invalid");
  });
});

describe("tech-writer issues", () => {
  it("lists issues beside every lessons block and says what belongs there", () => {
    const raw = readFileSync(join(root, "agents", "tech-writer.md"), "utf8");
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
