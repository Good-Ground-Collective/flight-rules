import { describe, expect, it } from "vitest";
import {
  FollowUpBundles,
  FollowUpBundleSchema,
  FollowUpEntrySchema,
} from "../follow-up-bundles.js";
import {
  OptionalNitpicks,
  OptionalNitpickBundleSchema,
  OptionalNitpickEntrySchema,
} from "../optional-nitpicks.js";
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
const bundles = new OptionalNitpicks();

describe("OptionalNitpicks", () => {
  it("fingerprints stably across whitespace and case", () => {
    const a = bundles.fingerprint(makeFinding());
    const b = bundles.fingerprint(makeFinding({ subject: "  scope   THE query " }));
    expect(a).toMatch(/^[a-f0-9]{16}$/);
    expect(a).toBe(b);
  });
  it("differs across category, and treats a missing category as empty", () => {
    expect(bundles.fingerprint(makeFinding({ category: "security" }))).not.toBe(
      bundles.fingerprint(makeFinding()),
    );
    expect(bundles.fingerprint(makeFinding({ category: undefined }))).toMatch(/^[a-f0-9]{16}$/);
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
    const existing = OptionalNitpickBundleSchema.parse({
      version: 1,
      entries: [first, second],
    });
    const refreshed = bundles.entry(makeFinding({ subject: "one", line: 20, severity: "minor" }));
    const added = bundles.entry(makeFinding({ subject: "Three" }));

    const merged = bundles.merge(existing, [refreshed, added]);

    expect(merged.entries.map((e) => e.subject)).toEqual(["One", "Two", "Three"]);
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

describe("FollowUpBundles (deprecated)", () => {
  it("keeps the old names working as aliases", () => {
    const legacy = new FollowUpBundles();
    expect(legacy).toBeInstanceOf(OptionalNitpicks);
    expect(legacy.entry(makeFinding())).toEqual(bundles.entry(makeFinding()));
    expect(FollowUpBundleSchema).toBe(OptionalNitpickBundleSchema);
    expect(FollowUpEntrySchema).toBe(OptionalNitpickEntrySchema);
  });
});
