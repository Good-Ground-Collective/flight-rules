import { z } from "zod";
import type { UnifiedDiffChanges } from "./diff-changes.js";
import { LateFindingGate } from "./late-finding-gate.js";
import { HeadShaSchema, NewFindingSchema, SeveritySchema } from "./review.schema.js";
import type { NewFinding, Severity } from "./review.schema.js";

export const NitFixRoundStateSchema = z.strictObject({
  version: z.literal(1),
  rounds: z.number().int().nonnegative().describe("Nit-fix rounds already reviewed on this PR."),
  nitpicks_head_sha: HeadShaSchema.optional().describe(
    "Absent until an APPROVED review leaves optional nitpicks.",
  ),
});

export type NitFixRoundState = z.infer<typeof NitFixRoundStateSchema>;
export type NitFixPhase = "none" | "nit-fix" | "capped";
export type NitFixDisposition = "block" | "post-non-blocking" | "drop";
export interface NitFixRoundOptions {
  changes?: UnifiedDiffChanges | undefined;
  approvedWithNitpicks: boolean;
  rounds: number;
  threshold?: Severity | undefined;
}

/**
 * Runs the single nit-fix round that follows an APPROVED review which left
 * optional nitpicks. `phase` is `nit-fix` when no round has been reviewed yet,
 * the previous review was APPROVED with nitpicks, and `changes` (the diff since
 * that reviewed head) is given; `capped` once a round has been reviewed; and
 * `none` otherwise, when `classify` returns `undefined` and the consumer uses
 * `LateFindingGate` as usual.
 *
 * In a round, a finding below `critical` whose range is not wholly on changed
 * lines of `changes` is dropped; a critical finding is kept wherever it is. A kept finding blocks only when it is blocking and its
 * severity ranks at or above `threshold` (default `major`); everything else
 * posts as non-blocking, and no new optional nitpicks are bundled. Once capped,
 * the threshold is `critical`, so nothing below it blocks; without `changes`
 * a capped review drops nothing. PR-wide findings (line 0) cannot be scoped to
 * the diff, so they too are dropped unless critical. Informational findings
 * never block: they post as non-blocking when in scope and drop otherwise.
 */
export class NitFixRoundGate {
  phase(options: NitFixRoundOptions): NitFixPhase {
    const rounds = z.number().int().nonnegative().parse(options.rounds);

    if (rounds >= 1) {
      return "capped";
    }
    if (options.approvedWithNitpicks && options.changes !== undefined) {
      return "nit-fix";
    }
    return "none";
  }

  classify(finding: NewFinding, options: NitFixRoundOptions): NitFixDisposition | undefined {
    const phase = this.phase(options);
    if (phase === "none") {
      return undefined;
    }

    const parsed = NewFindingSchema.parse(finding);
    const threshold =
      phase === "capped" ? "critical" : SeveritySchema.parse(options.threshold ?? "major");
    const severe =
      "severity" in parsed &&
      LateFindingGate.RANK[parsed.severity] >= LateFindingGate.RANK[threshold];
    const critical = "severity" in parsed && parsed.severity === "critical";

    if (
      !critical &&
      !NitFixRoundGate.inScope(options.changes, parsed.path, parsed.line, parsed.start_line)
    ) {
      return "drop";
    }
    return parsed.blocking && severe ? "block" : "post-non-blocking";
  }

  private static inScope(
    changes: UnifiedDiffChanges | undefined,
    path: string,
    line: number,
    startLine: number | undefined,
  ): boolean {
    if (line <= 0) {
      return false;
    }
    if (changes === undefined) {
      return true;
    }
    for (let at = startLine ?? line; at <= line; at += 1) {
      if (!changes.touches(path, at)) {
        return false;
      }
    }
    return true;
  }
}
