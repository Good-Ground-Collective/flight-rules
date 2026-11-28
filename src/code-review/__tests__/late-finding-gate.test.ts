import { describe, expect, it } from "vitest";
import { UnifiedDiffChanges } from "../diff-changes.js";
import { LateFindingGate } from "../late-finding-gate.js";
import { NewFindingSchema } from "../review.schema.js";

const makeFinding = (overrides = {}) =>
  NewFindingSchema.parse({
    path: "src/a.ts",
    line: 10,
    category: "design",
    label: "issue",
    type: "fix",
    blocking: false,
    severity: "major",
    subject: "Scope the query",
    discussion: "Records can cross tenants.",
    details: "Filter on tenantId.",
    resolved_when: "Scoped.",
    ...overrides,
  });
const makeNote = (overrides = {}) =>
  NewFindingSchema.parse({
    path: "src/a.ts",
    line: 10,
    label: "note",
    blocking: false,
    subject: "Scope the query",
    discussion: "Records can cross tenants.",
    ...overrides,
  });
const changes = UnifiedDiffChanges.parse(
  [
    "diff --git a/src/a.ts b/src/a.ts",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -50,0 +51,2 @@",
    "+x",
    "+y",
    "",
  ].join("\n"),
);
const gate = new LateFindingGate();

describe("LateFindingGate", () => {
  it("posts without changes", () => {
    expect(gate.classify(makeFinding(), {})).toBe("post");
  });
  it("posts PR-wide findings", () => {
    expect(gate.classify(makeFinding({ line: 0 }), { changes })).toBe("post");
  });
  it("posts touched ranges", () => {
    expect(
      gate.classify(makeFinding({ line: 52, start_line: 50 }), { changes }),
    ).toBe("post");
  });
  it("defers untouched major under the default threshold", () => {
    expect(gate.classify(makeFinding(), { changes })).toBe("defer");
  });
  it("posts untouched critical", () => {
    expect(
      gate.classify(makeFinding({ severity: "critical" }), { changes }),
    ).toBe("post");
  });
  it("posts untouched major when the threshold is major", () => {
    expect(gate.classify(makeFinding(), { changes, threshold: "major" })).toBe(
      "post",
    );
  });
  it("defers untouched minor under a major threshold", () => {
    expect(
      gate.classify(makeFinding({ severity: "minor" }), {
        changes,
        threshold: "major",
      }),
    ).toBe("defer");
  });
  it("defers untouched informational findings", () => {
    const note = makeNote();
    expect(gate.classify(note, { changes })).toBe("defer");
  });
  it("posts touched informational findings", () => {
    const note = makeNote({ line: 51 });
    expect(gate.classify(note, { changes })).toBe("post");
  });
});
