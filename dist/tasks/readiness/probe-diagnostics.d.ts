import { z } from "zod";
import type { ReadinessCheck } from "./readiness.schema.js";
declare const ProbeDiagnosticsPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    secrets: z.ZodDefault<z.ZodArray<z.ZodString>>;
    getSecrets: z.ZodOptional<z.ZodCustom<() => string[], () => string[]>>;
}, z.core.$strip>;
export interface ProbeDiagnostics {
    redact(text: string): string;
    /** Redacts what a reader sees of each check. */
    redactChecks(checks: ReadinessCheck[]): ReadinessCheck[];
    failure(name: string, error: unknown, required: boolean, fallback?: string): ReadinessCheck;
}
/** Keeps observed failure categories separate and removes credentials before diagnostics leave the process. */
export declare class RedactedProbeDiagnostics implements ProbeDiagnostics {
    private readonly secrets;
    private readonly getSecrets;
    constructor(props: z.input<typeof ProbeDiagnosticsPropsSchema>);
    /** Known secrets go first, so that a pattern can't cut one in two and leave its tail readable. */
    redact(text: string): string;
    redactChecks(checks: ReadinessCheck[]): ReadinessCheck[];
    failure(name: string, error: unknown, required: boolean, fallback?: string): ReadinessCheck;
}
export {};
