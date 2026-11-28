import { createHash } from "node:crypto";
import { z } from "zod";
import type { UnifiedDiffChanges } from "./diff-changes.js";
import {
  CategorySchema,
  NewFindingSchema,
  ReviewPathSchema,
  SeveritySchema,
} from "./review.schema.js";
import type { NewFinding, Severity } from "./review.schema.js";

export const FollowUpEntrySchema = z.strictObject({
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{16}$/)
    .describe("Stable across passes for the same path, category and subject."),
  path: ReviewPathSchema,
  start_line: z.number().int().positive().optional(),
  line: z.number().int().nonnegative(),
  severity: SeveritySchema.optional().describe(
    "Absent for informational findings.",
  ),
  category: CategorySchema.optional(),
  subject: z.string(),
  details: z
    .string()
    .optional()
    .describe("The finding's details, or its discussion when it has none."),
});
export const FollowUpBundleSchema = z.strictObject({
  version: z.literal(1),
  entries: z.array(FollowUpEntrySchema),
});

export type FollowUpEntry = z.infer<typeof FollowUpEntrySchema>;
export type FollowUpBundle = z.infer<typeof FollowUpBundleSchema>;
export type LateFindingDisposition = "post" | "defer";
export interface LateFindingOptions {
  changes?: UnifiedDiffChanges | undefined;
  threshold?: Severity | undefined;
}

/**
 * Decides whether a finding raised on a later pass is posted now or held for a
 * follow-up bundle. A finding is held only when the last reviewed head is known
 * (`changes` given), every line of its range was already in the PR, it is not
 * PR-wide, and its severity ranks below the threshold. Informational findings
 * have no severity and are held whenever the location test passes.
 */
export class LateFindingGate {
  classify(
    finding: NewFinding,
    options: LateFindingOptions,
  ): LateFindingDisposition {
    const parsed = NewFindingSchema.parse(finding);
    const threshold = SeveritySchema.parse(options.threshold ?? "critical");

    if (options.changes === undefined || parsed.line <= 0) {
      return "post";
    }
    if (options.changes.touches(parsed.path, parsed.line, parsed.start_line)) {
      return "post";
    }
    if (
      "severity" in parsed &&
      LateFindingGate.RANK[parsed.severity] >= LateFindingGate.RANK[threshold]
    ) {
      return "post";
    }
    return "defer";
  }

  private static readonly RANK: Record<Severity, number> = {
    critical: 3,
    major: 2,
    minor: 1,
    trivial: 0,
  };
}

/** Fingerprints, converts and merges findings held back for a later bundle. */
export class FollowUpBundles {
  fingerprint(finding: NewFinding): string {
    const parsed = NewFindingSchema.parse(finding);
    const subject = parsed.subject.trim().toLowerCase().replace(/\s+/g, " ");

    return createHash("sha256")
      .update(`${parsed.path}|${parsed.category ?? ""}|${subject}`)
      .digest("hex")
      .slice(0, 16);
  }

  entry(finding: NewFinding): FollowUpEntry {
    const parsed = NewFindingSchema.parse(finding);

    return FollowUpEntrySchema.parse({
      fingerprint: this.fingerprint(parsed),
      path: parsed.path,
      ...(parsed.start_line === undefined
        ? {}
        : { start_line: parsed.start_line }),
      line: parsed.line,
      ...("severity" in parsed ? { severity: parsed.severity } : {}),
      ...(parsed.category === undefined ? {} : { category: parsed.category }),
      subject: parsed.subject,
      details: parsed.details ?? parsed.discussion,
    });
  }

  merge(existing: FollowUpBundle, incoming: FollowUpEntry[]): FollowUpBundle {
    const bundle = FollowUpBundleSchema.parse(existing);
    const entries = new Map(
      bundle.entries.map((entry) => [entry.fingerprint, entry]),
    );

    for (const fresh of z.array(FollowUpEntrySchema).parse(incoming)) {
      const seen = entries.get(fresh.fingerprint);
      if (seen === undefined) {
        entries.set(fresh.fingerprint, fresh);
        continue;
      }

      entries.set(fresh.fingerprint, {
        fingerprint: seen.fingerprint,
        path: seen.path,
        line: fresh.line,
        ...(fresh.start_line === undefined
          ? {}
          : { start_line: fresh.start_line }),
        ...(fresh.severity === undefined ? {} : { severity: fresh.severity }),
        ...(seen.category === undefined ? {} : { category: seen.category }),
        subject: seen.subject,
        ...(seen.details === undefined ? {} : { details: seen.details }),
      });
    }

    return { version: 1, entries: [...entries.values()] };
  }
}
