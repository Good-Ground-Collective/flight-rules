import { describe, expect, it } from "vitest";
import { UnifiedDiffChanges } from "../diff-changes.js";
import { NitFixRoundGate, NitFixRoundStateSchema } from "../nit-fix-round-gate.js";
import { NewFindingSchema } from "../review.schema.js";

const makeFinding = (overrides = {}) =>
  NewFindingSchema.parse({
    path: "src/a.ts",
    line: 51,
    category: "design",
    label: "issue",
    type: "fix",
    blocking: true,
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
    line: 51,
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
const round = { changes, approvedWithNitpicks: true, rounds: 0 };
const capped = { changes, approvedWithNitpicks: false, rounds: 1 };
const gate = new NitFixRoundGate();

describe("NitFixRoundGate", () => {
  it("enters the round after an APPROVED review with nitpicks and new commits", () => {
    expect(gate.phase(round)).toBe("nit-fix");
  });
  it("stays out without nitpicks or without new commits", () => {
    expect(gate.phase({ ...round, approvedWithNitpicks: false })).toBe("none");
    expect(gate.phase({ approvedWithNitpicks: true, rounds: 0 })).toBe("none");
    expect(gate.classify(makeFinding(), { ...round, approvedWithNitpicks: false })).toBeUndefined();
  });
  it("caps after one round, whatever the previous outcome", () => {
    expect(gate.phase(capped)).toBe("capped");
    expect(gate.phase({ approvedWithNitpicks: false, rounds: 2 })).toBe("capped");
  });
  it("blocks a blocking finding at the default major threshold in the fix diff", () => {
    expect(gate.classify(makeFinding(), round)).toBe("block");
  });
  it("posts a non-blocking finding in the fix diff as non-blocking", () => {
    expect(gate.classify(makeFinding({ blocking: false }), round)).toBe("post-non-blocking");
  });
  it("posts a blocking finding below the threshold as non-blocking", () => {
    expect(gate.classify(makeFinding({ severity: "minor" }), round)).toBe("post-non-blocking");
    expect(gate.classify(makeFinding(), { ...round, threshold: "critical" })).toBe(
      "post-non-blocking",
    );
  });
  it("drops findings outside the fix diff unless critical", () => {
    expect(gate.classify(makeFinding({ line: 10 }), round)).toBe("drop");
    expect(gate.classify(makeFinding({ line: 10, severity: "critical" }), round)).toBe("block");
    expect(
      gate.classify(makeFinding({ start_line: 50, line: 52, severity: "critical" }), capped),
    ).toBe("block");
  });
  it("drops ranges only partly in the fix diff", () => {
    expect(gate.classify(makeFinding({ start_line: 50, line: 52 }), round)).toBe("drop");
    expect(gate.classify(makeFinding({ start_line: 51, line: 52 }), round)).toBe("block");
  });
  it("drops PR-wide findings unless critical", () => {
    expect(gate.classify(makeFinding({ line: 0 }), round)).toBe("drop");
    expect(gate.classify(makeFinding({ line: 0, severity: "critical" }), round)).toBe("block");
  });
  it("posts informational findings in the fix diff and drops the rest", () => {
    expect(gate.classify(makeNote(), round)).toBe("post-non-blocking");
    expect(gate.classify(makeNote({ line: 10 }), round)).toBe("drop");
    expect(gate.classify(makeNote({ line: 0 }), round)).toBe("drop");
  });
  it("blocks nothing below critical once capped", () => {
    expect(gate.classify(makeFinding(), capped)).toBe("post-non-blocking");
    expect(gate.classify(makeFinding(), { ...capped, threshold: "trivial" })).toBe(
      "post-non-blocking",
    );
    expect(gate.classify(makeFinding({ severity: "critical" }), capped)).toBe("block");
    expect(gate.classify(makeFinding({ line: 10 }), capped)).toBe("drop");
  });
  it("drops nothing when capped without a diff", () => {
    const options = { approvedWithNitpicks: false, rounds: 1 };
    expect(gate.classify(makeFinding({ line: 10 }), options)).toBe("post-non-blocking");
    expect(gate.classify(makeFinding({ line: 0 }), options)).toBe("post-non-blocking");
    expect(gate.classify(makeNote({ line: 0 }), options)).toBe("post-non-blocking");
    expect(gate.classify(makeFinding({ line: 10, severity: "critical" }), options)).toBe("block");
  });
  it("parses the persisted state", () => {
    expect(
      NitFixRoundStateSchema.parse({
        version: 1,
        rounds: 1,
        nitpicks_head_sha: "a".repeat(40),
      }),
    ).toMatchObject({ rounds: 1 });
    expect(() => NitFixRoundStateSchema.parse({ version: 1, rounds: -1 })).toThrow();
    expect(() =>
      NitFixRoundStateSchema.parse({
        version: 1,
        rounds: 0,
        nitpicks_head_sha: "abc",
      }),
    ).toThrow();
  });
});
