import { describe, expect, it } from "vitest";
import { UnifiedDiffChanges } from "../diff-changes.js";
import {
  FollowUpBundles,
  FollowUpBundleSchema,
  LateFindingGate,
} from "../follow-up.js";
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
const bundles = new FollowUpBundles();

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

describe("FollowUpBundles", () => {
  it("fingerprints stably across whitespace and case", () => {
    const a = bundles.fingerprint(makeFinding());
    const b = bundles.fingerprint(
      makeFinding({ subject: "  scope   THE query " }),
    );
    expect(a).toMatch(/^[a-f0-9]{16}$/);
    expect(a).toBe(b);
  });
  it("differs across category, and treats a missing category as empty", () => {
    expect(bundles.fingerprint(makeFinding({ category: "security" }))).not.toBe(
      bundles.fingerprint(makeFinding()),
    );
    expect(bundles.fingerprint(makeFinding({ category: undefined }))).toMatch(
      /^[a-f0-9]{16}$/,
    );
  });
  it("builds entries from details or discussion", () => {
    expect(bundles.entry(makeFinding()).details).toBe("Filter on tenantId.");
    const note = makeNote();
    const entry = bundles.entry(note);
    expect(entry.details).toBe("Records can cross tenants.");
    expect(entry.severity).toBeUndefined();
  });
  it("merges: keeps order, appends unseen, refreshes re-seen", () => {
    const first = bundles.entry(makeFinding({ subject: "One", start_line: 8 }));
    const second = bundles.entry(makeFinding({ subject: "Two" }));
    const existing = FollowUpBundleSchema.parse({
      version: 1,
      entries: [first, second],
    });
    const refreshed = bundles.entry(
      makeFinding({ subject: "one", line: 20, severity: "minor" }),
    );
    const added = bundles.entry(makeFinding({ subject: "Three" }));

    const merged = bundles.merge(existing, [refreshed, added]);

    expect(merged.entries.map((e) => e.subject)).toEqual([
      "One",
      "Two",
      "Three",
    ]);
    expect(merged.entries[0]).toMatchObject({ line: 20, severity: "minor" });
    expect(merged.entries[0]?.start_line).toBeUndefined();
    expect(merged.entries[0]?.subject).toBe("One");
  });
  it("merge does not duplicate repeated incoming fingerprints", () => {
    const one = bundles.entry(makeFinding());
    const merged = bundles.merge({ version: 1, entries: [] }, [one, one]);
    expect(merged.entries).toHaveLength(1);
  });
});
