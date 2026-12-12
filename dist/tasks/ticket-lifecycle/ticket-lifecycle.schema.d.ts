import { z } from 'zod';
export declare const TicketLifecycleEventSchema: z.ZodEnum<{
    merged: "merged";
    started: "started";
    "pr-opened": "pr-opened";
}>;
export type TicketLifecycleEvent = z.infer<typeof TicketLifecycleEventSchema>;
export declare const TicketAdvanceResultSchema: z.ZodObject<{
    id: z.ZodString;
    event: z.ZodEnum<{
        merged: "merged";
        started: "started";
        "pr-opened": "pr-opened";
    }>;
    outcome: z.ZodEnum<{
        failed: "failed";
        moved: "moved";
        unchanged: "unchanged";
    }>;
    from: z.ZodNullable<z.ZodString>;
    moved: z.ZodArray<z.ZodString>;
    reason: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export type TicketAdvanceResult = z.infer<typeof TicketAdvanceResultSchema>;
