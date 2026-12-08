import { createHash } from "node:crypto";
import { z } from "zod";
import {
  CategorySchema,
  NewFindingSchema,
  ReviewPathSchema,
  SeveritySchema,
} from "./review.schema.js";
import type { NewFinding } from "./review.schema.js";

export const OptionalNitpickEntrySchema = z.strictObject({
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{16}$/)
    .describe("Stable across passes for the same path, category and subject."),
  path: ReviewPathSchema,
  start_line: z.number().int().positive().optional(),
  line: z.number().int().nonnegative(),
  severity: SeveritySchema.optional().describe("Absent for informational findings."),
  category: CategorySchema.optional(),
  subject: z.string(),
  details: z
    .string()
    .optional()
    .describe("The finding's details, or its discussion when it has none."),
});
export const OptionalNitpickBundleSchema = z.strictObject({
  version: z.literal(1),
  entries: z.array(OptionalNitpickEntrySchema),
});

export type OptionalNitpickEntry = z.infer<typeof OptionalNitpickEntrySchema>;
export type OptionalNitpickBundle = z.infer<typeof OptionalNitpickBundleSchema>;

/**
 * Fingerprints, converts and merges optional nitpicks: findings held back from
 * blocking that the author may fix in the same PR. They replace the earlier
 * "potential follow-up issues", and fixing them starts at most one nit-fix
 * round (see `NitFixRoundGate`).
 */
export class OptionalNitpicks {
  fingerprint(finding: NewFinding): string {
    const parsed = NewFindingSchema.parse(finding);
    const subject = parsed.subject.trim().toLowerCase().replace(/\s+/g, " ");

    return createHash("sha256")
      .update(`${parsed.path}|${parsed.category ?? ""}|${subject}`)
      .digest("hex")
      .slice(0, 16);
  }

  entry(finding: NewFinding): OptionalNitpickEntry {
    const parsed = NewFindingSchema.parse(finding);

    return OptionalNitpickEntrySchema.parse({
      fingerprint: this.fingerprint(parsed),
      path: parsed.path,
      ...(parsed.start_line === undefined ? {} : { start_line: parsed.start_line }),
      line: parsed.line,
      ...("severity" in parsed ? { severity: parsed.severity } : {}),
      ...(parsed.category === undefined ? {} : { category: parsed.category }),
      subject: parsed.subject,
      details: parsed.details ?? parsed.discussion,
    });
  }

  merge(existing: OptionalNitpickBundle, incoming: OptionalNitpickEntry[]): OptionalNitpickBundle {
    const bundle = OptionalNitpickBundleSchema.parse(existing);
    const entries = new Map(bundle.entries.map((entry) => [entry.fingerprint, entry]));

    for (const fresh of z.array(OptionalNitpickEntrySchema).parse(incoming)) {
      const seen = entries.get(fresh.fingerprint);
      if (seen === undefined) {
        entries.set(fresh.fingerprint, fresh);
        continue;
      }

      entries.set(fresh.fingerprint, {
        fingerprint: seen.fingerprint,
        path: seen.path,
        line: fresh.line,
        ...(fresh.start_line === undefined ? {} : { start_line: fresh.start_line }),
        ...(fresh.severity === undefined ? {} : { severity: fresh.severity }),
        ...(seen.category === undefined ? {} : { category: seen.category }),
        subject: seen.subject,
        ...(seen.details === undefined ? {} : { details: seen.details }),
      });
    }

    return { version: 1, entries: [...entries.values()] };
  }
}
