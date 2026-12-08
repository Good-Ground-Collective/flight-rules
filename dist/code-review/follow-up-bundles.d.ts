import { OptionalNitpicks } from "./optional-nitpicks.js";
import type { OptionalNitpickBundle, OptionalNitpickEntry } from "./optional-nitpicks.js";
/** @deprecated Use `OptionalNitpickEntrySchema`; removed in the next major release. */
export declare const FollowUpEntrySchema: import("zod").ZodObject<{
    fingerprint: import("zod").ZodString;
    path: import("zod").ZodString;
    start_line: import("zod").ZodOptional<import("zod").ZodNumber>;
    line: import("zod").ZodNumber;
    severity: import("zod").ZodOptional<import("zod").ZodEnum<{
        critical: "critical";
        major: "major";
        minor: "minor";
        trivial: "trivial";
    }>>;
    category: import("zod").ZodOptional<import("zod").ZodEnum<{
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
    subject: import("zod").ZodString;
    details: import("zod").ZodOptional<import("zod").ZodString>;
}, import("zod/v4/core").$strict>;
/** @deprecated Use `OptionalNitpickBundleSchema`; removed in the next major release. */
export declare const FollowUpBundleSchema: import("zod").ZodObject<{
    version: import("zod").ZodLiteral<1>;
    entries: import("zod").ZodArray<import("zod").ZodObject<{
        fingerprint: import("zod").ZodString;
        path: import("zod").ZodString;
        start_line: import("zod").ZodOptional<import("zod").ZodNumber>;
        line: import("zod").ZodNumber;
        severity: import("zod").ZodOptional<import("zod").ZodEnum<{
            critical: "critical";
            major: "major";
            minor: "minor";
            trivial: "trivial";
        }>>;
        category: import("zod").ZodOptional<import("zod").ZodEnum<{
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
        subject: import("zod").ZodString;
        details: import("zod").ZodOptional<import("zod").ZodString>;
    }, import("zod/v4/core").$strict>>;
}, import("zod/v4/core").$strict>;
/** @deprecated Use `OptionalNitpickEntry`; removed in the next major release. */
export type FollowUpEntry = OptionalNitpickEntry;
/** @deprecated Use `OptionalNitpickBundle`; removed in the next major release. */
export type FollowUpBundle = OptionalNitpickBundle;
/** @deprecated Use `OptionalNitpicks`; removed in the next major release. */
export declare class FollowUpBundles extends OptionalNitpicks {
}
