import { z } from "zod";
import type { UnifiedDiffChanges } from "./diff-changes.js";
import type { NewFinding, Severity } from "./review.schema.js";
export declare const NitFixRoundStateSchema: z.ZodObject<{
    version: z.ZodLiteral<1>;
    rounds: z.ZodNumber;
    nitpicks_head_sha: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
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
export declare class NitFixRoundGate {
    phase(options: NitFixRoundOptions): NitFixPhase;
    classify(finding: NewFinding, options: NitFixRoundOptions): NitFixDisposition | undefined;
    private static inScope;
}
