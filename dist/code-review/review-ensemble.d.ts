import { z } from "zod";
import type { NewFinding, Review } from "./review.schema.js";
export declare const VerdictSchema: z.ZodObject<{
    key: z.ZodString;
    verdict: z.ZodEnum<{
        rejected: "rejected";
        confirmed: "confirmed";
    }>;
    reason: z.ZodString;
}, z.core.$strict>;
export type Verdict = z.infer<typeof VerdictSchema>;
export interface MergeTrace {
    survivor: string;
    merged: string[];
    lens_indexes: number[];
}
export interface EnsembleMerge {
    review: Review;
    trace: MergeTrace[];
}
export interface VerdictApplication {
    review: Review;
    dropped: {
        key: string;
        reason: string;
    }[];
    problems: string[];
}
/**
 * Merges independent lens passes over one head into a single candidate review, then lets a
 * verifier veto findings. Duplicate detection is rule-based so the same lenses always merge the
 * same way; the verifier can only drop findings, never add or alter them.
 */
export declare class ReviewEnsemble {
    static key(finding: NewFinding): string;
    static merge(input: {
        lenses: Review[];
        primary: number;
    }): EnsembleMerge;
    static applyVerdicts(review: Review, verdicts: Verdict[]): VerdictApplication;
    private static checkLenses;
    private static group;
    private static sameIssue;
    private static overlaps;
    private static similarity;
    private static combine;
    private static priorFindings;
    private static extensions;
    private static unionMandates;
    private static unionFiles;
    private static outcome;
}
