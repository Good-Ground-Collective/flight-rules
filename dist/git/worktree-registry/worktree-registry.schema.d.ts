import { z } from "zod";
export declare const maxRegisteredWorktrees = 200;
export declare const WorktreeTicketSchema: z.ZodString;
export declare const WorktreeRecordSchema: z.ZodObject<{
    ticket: z.ZodString;
    path: z.ZodString;
    branch: z.ZodString;
    base: z.ZodString;
    createdAt: z.ZodISODateTime;
    missionScope: z.ZodOptional<z.ZodString>;
    missionId: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type WorktreeRecord = z.infer<typeof WorktreeRecordSchema>;
export declare const StoredWorktreesSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    worktrees: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        branch: z.ZodString;
        base: z.ZodString;
        createdAt: z.ZodISODateTime;
        missionScope: z.ZodOptional<z.ZodString>;
        missionId: z.ZodOptional<z.ZodString>;
        path: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
