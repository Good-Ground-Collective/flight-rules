import { z } from 'zod';
/** One started mission's state in one checkout: the go-ahead it was given and the items it settled. */
export declare const MissionRunSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    repositoryRoot: z.ZodString;
    scope: z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>;
    id: z.ZodString;
    goAhead: z.ZodObject<{
        givenAt: z.ZodString;
        trustedLogins: z.ZodArray<z.ZodString>;
        baseBranch: z.ZodNullable<z.ZodString>;
        subset: z.ZodNullable<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    settled: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        headSha: z.ZodNullable<z.ZodString>;
        reason: z.ZodString;
        settledAt: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type MissionRun = z.infer<typeof MissionRunSchema>;
/** What identifies a run: the checkout it started in and its scope. */
export interface MissionRunKey {
    repositoryRoot: string;
    scope: MissionRun['scope'];
    id: string;
}
