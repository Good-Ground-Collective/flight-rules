import { z } from "zod";
export declare const MandateStateSchema: z.ZodEnum<{
    reviewed: "reviewed";
    enforced: "enforced";
    waived: "waived";
    not_applicable: "not_applicable";
}>;
export declare const LintStatusSchema: z.ZodEnum<{
    failed: "failed";
    absent: "absent";
    ran: "ran";
}>;
export type MandateState = z.infer<typeof MandateStateSchema>;
export type LintStatus = z.infer<typeof LintStatusSchema>;
export declare const MandateCoverageSchema: z.ZodObject<{
    id: z.ZodString;
    charter: z.ZodString;
    state: z.ZodEnum<{
        reviewed: "reviewed";
        enforced: "enforced";
        waived: "waived";
        not_applicable: "not_applicable";
    }>;
    files: z.ZodArray<z.ZodString>;
    note: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/**
 * One changed file the reviewer accounted for. Deleted files need no entry; a renamed file is
 * listed under its new path, which is what the reviewer can read at the head.
 */
export declare const FileCoverageSchema: z.ZodObject<{
    path: z.ZodString;
    state: z.ZodEnum<{
        reviewed: "reviewed";
        not_applicable: "not_applicable";
        skipped_generated: "skipped_generated";
        skipped_binary: "skipped_binary";
    }>;
    hunks_reviewed: z.ZodOptional<z.ZodNumber>;
    note: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const FlightRulesExtensionSchema: z.ZodObject<{
    charterCoverage: z.ZodObject<{
        charters: z.ZodArray<z.ZodString>;
        mandates: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            charter: z.ZodString;
            state: z.ZodEnum<{
                reviewed: "reviewed";
                enforced: "enforced";
                waived: "waived";
                not_applicable: "not_applicable";
            }>;
            files: z.ZodArray<z.ZodString>;
            note: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    coverage: z.ZodOptional<z.ZodObject<{
        files: z.ZodArray<z.ZodObject<{
            path: z.ZodString;
            state: z.ZodEnum<{
                reviewed: "reviewed";
                not_applicable: "not_applicable";
                skipped_generated: "skipped_generated";
                skipped_binary: "skipped_binary";
            }>;
            hunks_reviewed: z.ZodOptional<z.ZodNumber>;
            note: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    lint: z.ZodObject<{
        status: z.ZodEnum<{
            failed: "failed";
            absent: "absent";
            ran: "ran";
        }>;
        detail: z.ZodString;
    }, z.core.$strict>;
    counts: z.ZodObject<{
        tierA: z.ZodNumber;
        tierB: z.ZodNumber;
        holistic: z.ZodNumber;
    }, z.core.$strict>;
}, z.core.$strict>;
export type MandateCoverage = z.infer<typeof MandateCoverageSchema>;
export type FileCoverage = z.infer<typeof FileCoverageSchema>;
export type FlightRulesExtension = z.infer<typeof FlightRulesExtensionSchema>;
declare const OptionsSchema: z.ZodObject<{
    lintStatuses: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        failed: "failed";
        absent: "absent";
        ran: "ran";
    }>>>;
    mandateStates: z.ZodOptional<z.ZodArray<z.ZodEnum<{
        reviewed: "reviewed";
        enforced: "enforced";
        waived: "waived";
        not_applicable: "not_applicable";
    }>>>;
}, z.core.$strict>;
export type FlightRulesExtensionOptions = z.input<typeof OptionsSchema>;
declare const ReviewLikeSchema: z.ZodObject<{
    review_complete: z.ZodBoolean;
    incomplete_reason: z.ZodOptional<z.ZodString>;
    extensions: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strip>;
export interface ReviewExtensionPolicy {
    /** Problems that make a pass INCOMPLETE: an incomplete review, or a missing or invalid extension. */
    problems(input: {
        review: z.input<typeof ReviewLikeSchema>;
        tierA: string[];
        charters: string[];
        options?: FlightRulesExtensionOptions;
    }): string[];
    /**
     * Changed paths the reviewer did not account for in `coverage.files`, and duplicate entries.
     * Callers pass the changed paths as they are at the head: renamed files under their new path,
     * deleted files left out.
     */
    fileCoverageProblems(input: {
        review: z.input<typeof ReviewLikeSchema>;
        changedPaths: string[];
    }): string[];
    /** A new draft-07 transport schema with `extensions.flight_rules` required. */
    withExtension(transportSchema: unknown, options?: FlightRulesExtensionOptions): Record<string, unknown>;
}
/** The `extensions.flight_rules` review extension: its schema, its problems check and the schema splice. */
export declare class FlightRulesExtensions implements ReviewExtensionPolicy {
    private readonly defaults;
    constructor(props?: FlightRulesExtensionOptions);
    problems(input: Parameters<ReviewExtensionPolicy["problems"]>[0]): string[];
    fileCoverageProblems(input: Parameters<ReviewExtensionPolicy["fileCoverageProblems"]>[0]): string[];
    withExtension(transportSchema: unknown, options?: FlightRulesExtensionOptions): Record<string, unknown>;
    private extensionSchema;
    private resolve;
}
export {};
