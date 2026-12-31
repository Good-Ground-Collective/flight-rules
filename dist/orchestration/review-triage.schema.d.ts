import { z } from "zod";
export declare const ReviewTriageReportSchema: z.ZodObject<{
    summary: z.ZodString;
    headSha: z.ZodString;
    findings: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        id: z.ZodString;
        disposition: z.ZodLiteral<"fix">;
        evidence: z.ZodString;
        criterion: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        id: z.ZodString;
        disposition: z.ZodLiteral<"ignore">;
        evidence: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        id: z.ZodString;
        disposition: z.ZodLiteral<"needs_input">;
        evidence: z.ZodString;
        question: z.ZodString;
    }, z.core.$strict>], "disposition">>;
    openQuestions: z.ZodOptional<z.ZodArray<z.ZodString>>;
    lessons: z.ZodOptional<z.ZodArray<z.ZodObject<{
        note: z.ZodPipe<z.ZodString, z.ZodString>;
        usefulWhen: z.ZodPipe<z.ZodString, z.ZodString>;
    }, z.core.$strict>>>;
    issues: z.ZodOptional<z.ZodArray<z.ZodObject<{
        kind: z.ZodEnum<{
            problem: "problem";
            improvement: "improvement";
        }>;
        area: z.ZodPipe<z.ZodString, z.ZodString>;
        component: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodString>>;
        summary: z.ZodPipe<z.ZodString, z.ZodString>;
        details: z.ZodPipe<z.ZodString, z.ZodString>;
        workaround: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodString>>;
        suggestion: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodString>>;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export type ReviewTriageReport = z.infer<typeof ReviewTriageReportSchema>;
