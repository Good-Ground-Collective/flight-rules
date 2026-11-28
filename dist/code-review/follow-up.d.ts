import { z } from "zod";
import type { UnifiedDiffChanges } from "./diff-changes.js";
import type { NewFinding, Severity } from "./review.schema.js";
export declare const FollowUpEntrySchema: z.ZodObject<{
    fingerprint: z.ZodString;
    path: z.ZodString;
    start_line: z.ZodOptional<z.ZodNumber>;
    line: z.ZodNumber;
    severity: z.ZodOptional<z.ZodEnum<{
        critical: "critical";
        major: "major";
        minor: "minor";
        trivial: "trivial";
    }>>;
    category: z.ZodOptional<z.ZodEnum<{
        docs: "docs";
        security: "security";
        correctness: "correctness";
        data: "data";
        deployment: "deployment";
        design: "design";
        testing: "testing";
        performance: "performance";
        readability: "readability";
    }>>;
    subject: z.ZodString;
    details: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const FollowUpBundleSchema: z.ZodObject<{
    version: z.ZodLiteral<1>;
    entries: z.ZodArray<z.ZodObject<{
        fingerprint: z.ZodString;
        path: z.ZodString;
        start_line: z.ZodOptional<z.ZodNumber>;
        line: z.ZodNumber;
        severity: z.ZodOptional<z.ZodEnum<{
            critical: "critical";
            major: "major";
            minor: "minor";
            trivial: "trivial";
        }>>;
        category: z.ZodOptional<z.ZodEnum<{
            docs: "docs";
            security: "security";
            correctness: "correctness";
            data: "data";
            deployment: "deployment";
            design: "design";
            testing: "testing";
            performance: "performance";
            readability: "readability";
        }>>;
        subject: z.ZodString;
        details: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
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
export declare class LateFindingGate {
    classify(finding: NewFinding, options: LateFindingOptions): LateFindingDisposition;
    private static readonly RANK;
}
/** Fingerprints, converts and merges findings held back for a later bundle. */
export declare class FollowUpBundles {
    fingerprint(finding: NewFinding): string;
    entry(finding: NewFinding): FollowUpEntry;
    merge(existing: FollowUpBundle, incoming: FollowUpEntry[]): FollowUpBundle;
}
