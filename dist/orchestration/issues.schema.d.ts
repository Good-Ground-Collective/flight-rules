import { z } from "zod";
export declare const IssueSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const IssuesSchema: z.ZodArray<z.ZodObject<{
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
}, z.core.$strict>>;
export type Issue = z.infer<typeof IssueSchema>;
