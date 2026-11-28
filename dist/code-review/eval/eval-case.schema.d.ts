import { z } from "zod";
export declare const EvalIssueSchema: z.ZodObject<{
    id: z.ZodString;
    path: z.ZodString;
    start_line: z.ZodOptional<z.ZodNumber>;
    line: z.ZodNumber;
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
    severity: z.ZodOptional<z.ZodEnum<{
        critical: "critical";
        major: "major";
        minor: "minor";
        trivial: "trivial";
    }>>;
    description: z.ZodString;
}, z.core.$strict>;
export declare const EvalCaseSchema: z.ZodObject<{
    id: z.ZodString;
    repo: z.ZodString;
    base_sha: z.ZodString;
    head_sha: z.ZodString;
    dataset: z.ZodString;
    exhaustive: z.ZodDefault<z.ZodBoolean>;
    issues: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        path: z.ZodString;
        start_line: z.ZodOptional<z.ZodNumber>;
        line: z.ZodNumber;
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
        severity: z.ZodOptional<z.ZodEnum<{
            critical: "critical";
            major: "major";
            minor: "minor";
            trivial: "trivial";
        }>>;
        description: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type EvalIssue = z.infer<typeof EvalIssueSchema>;
export type EvalCase = z.infer<typeof EvalCaseSchema>;
export type EvalCaseInput = z.input<typeof EvalCaseSchema>;
