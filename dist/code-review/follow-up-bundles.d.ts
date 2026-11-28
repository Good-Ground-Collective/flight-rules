import { z } from "zod";
import type { NewFinding } from "./review.schema.js";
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
/** Fingerprints, converts and merges findings held back for a later bundle. */
export declare class FollowUpBundles {
    fingerprint(finding: NewFinding): string;
    entry(finding: NewFinding): FollowUpEntry;
    merge(existing: FollowUpBundle, incoming: FollowUpEntry[]): FollowUpBundle;
}
