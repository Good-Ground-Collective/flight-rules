import type { UnifiedDiffChanges } from "./diff-changes.js";
import type { NewFinding, Severity } from "./review.schema.js";
export type LateFindingDisposition = "post" | "defer";
export interface LateFindingOptions {
    changes?: UnifiedDiffChanges | undefined;
    threshold?: Severity | undefined;
}
/**
 * Decides whether a finding raised on a later pass is posted now or held as an
 * optional nitpick. A finding is held only when the last reviewed head is known
 * (`changes` given), every line of its range was already in the PR, it is not
 * PR-wide, and its severity ranks below the threshold. Informational findings
 * have no severity and are held whenever the location test passes.
 */
export declare class LateFindingGate {
    classify(finding: NewFinding, options: LateFindingOptions): LateFindingDisposition;
    static readonly RANK: Record<Severity, number>;
}
