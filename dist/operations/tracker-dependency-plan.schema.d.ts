import { z } from "zod";
export declare const edgeResult: z.ZodObject<{
    ticket: z.ZodString;
    ticketEpic: z.ZodString;
    blockedBy: z.ZodString;
    blockerEpic: z.ZodNullable<z.ZodString>;
    justification: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const TrackerDependencyPlanSchema: z.ZodObject<{
    waves: z.ZodArray<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        status: z.ZodString;
        blockedBy: z.ZodArray<z.ZodString>;
        repository: z.ZodNullable<z.ZodString>;
        epicId: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    cycles: z.ZodArray<z.ZodString>;
    crossEpicEdges: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        ticketEpic: z.ZodString;
        blockedBy: z.ZodString;
        blockerEpic: z.ZodNullable<z.ZodString>;
        justification: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    warnings: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
