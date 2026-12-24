import { z } from 'zod';
/** One started mission's state: the go-ahead it was given and the items it settled, keyed by the tracker work it carries. */
export declare const MissionRunSchema: z.ZodObject<{
    held: z.ZodOptional<z.ZodNullable<z.ZodObject<{
        at: z.ZodISODateTime;
        by: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>>;
    scope: z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>;
    id: z.ZodString;
    goAhead: z.ZodObject<{
        givenAt: z.ZodString;
        trustedLogins: z.ZodArray<z.ZodString>;
        baseBranch: z.ZodNullable<z.ZodString>;
        bases: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
        subset: z.ZodNullable<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    settled: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        action: z.ZodEnum<{
            start: "start";
            merge: "merge";
            remediate: "remediate";
            close: "close";
            wait: "wait";
            human: "human";
            none: "none";
        }>;
        headSha: z.ZodNullable<z.ZodString>;
        reason: z.ZodString;
        settledAt: z.ZodString;
    }, z.core.$strip>>;
    v: z.ZodLiteral<2>;
    trackerIdentity: z.ZodString;
    repositories: z.ZodOptional<z.ZodArray<z.ZodObject<{
        repository: z.ZodString;
        mainCheckout: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export type MissionRun = z.infer<typeof MissionRunSchema>;
/** A run stored before missions were keyed by tracker: it belongs to the checkout it started in. */
export declare const LegacyMissionRunSchema: z.ZodObject<{
    scope: z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>;
    id: z.ZodString;
    goAhead: z.ZodObject<{
        givenAt: z.ZodString;
        trustedLogins: z.ZodArray<z.ZodString>;
        baseBranch: z.ZodNullable<z.ZodString>;
        bases: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
        subset: z.ZodNullable<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    settled: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        action: z.ZodEnum<{
            start: "start";
            merge: "merge";
            remediate: "remediate";
            close: "close";
            wait: "wait";
            human: "human";
            none: "none";
        }>;
        headSha: z.ZodNullable<z.ZodString>;
        reason: z.ZodString;
        settledAt: z.ZodString;
    }, z.core.$strip>>;
    v: z.ZodLiteral<1>;
    repositoryRoot: z.ZodString;
}, z.core.$strip>;
export type LegacyMissionRun = z.infer<typeof LegacyMissionRunSchema>;
/** What identifies a run: the tracker, the scope and the id. */
export interface MissionRunKey {
    trackerIdentity: string;
    scope: MissionRun['scope'];
    id: string;
}
