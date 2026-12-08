import { z } from "zod";
import type { NewFinding } from "./review.schema.js";
export declare const OptionalNitpickEntrySchema: z.ZodObject<{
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
export declare const OptionalNitpickBundleSchema: z.ZodObject<{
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
export type OptionalNitpickEntry = z.infer<typeof OptionalNitpickEntrySchema>;
export type OptionalNitpickBundle = z.infer<typeof OptionalNitpickBundleSchema>;
/**
 * Fingerprints, converts and merges optional nitpicks: findings held back from
 * blocking that the author may fix in the same PR. They replace the earlier
 * "potential follow-up issues", and fixing them starts at most one nit-fix
 * round (see `NitFixRoundGate`).
 */
export declare class OptionalNitpicks {
    fingerprint(finding: NewFinding): string;
    entry(finding: NewFinding): OptionalNitpickEntry;
    merge(existing: OptionalNitpickBundle, incoming: OptionalNitpickEntry[]): OptionalNitpickBundle;
}
