import type { UnifiedDiffChanges } from "./diff-changes.js";
import { NewFindingSchema, SeveritySchema } from "./review.schema.js";
import type { NewFinding, Severity } from "./review.schema.js";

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
