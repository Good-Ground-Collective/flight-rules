import { z } from 'zod';
import type { MissionRunKey } from '../mission-run/mission-run.schema.js';
export declare const missionQuestionLimit = 200;
export declare const missionQuestionAsksLength = 500;
/** A question put to a person while a mission runs and not yet answered or dropped. */
export declare const MissionQuestionSchema: z.ZodObject<{
    questionId: z.ZodString;
    route: z.ZodEnum<{
        tools: "tools";
        commands: "commands";
    }>;
    ticket: z.ZodNullable<z.ZodString>;
    asks: z.ZodString;
    sessionId: z.ZodNullable<z.ZodString>;
    askedAt: z.ZodISODateTime;
}, z.core.$strip>;
export type MissionQuestion = z.infer<typeof MissionQuestionSchema>;
/** One mission's open questions, keyed like its run: the tracker, the scope and the id. */
export declare const MissionQuestionFileSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    trackerIdentity: z.ZodString;
    scope: z.ZodEnum<{
        epic: "epic";
        initiative: "initiative";
    }>;
    id: z.ZodString;
    questions: z.ZodArray<z.ZodObject<{
        questionId: z.ZodString;
        route: z.ZodEnum<{
            tools: "tools";
            commands: "commands";
        }>;
        ticket: z.ZodNullable<z.ZodString>;
        asks: z.ZodString;
        sessionId: z.ZodNullable<z.ZodString>;
        askedAt: z.ZodISODateTime;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type MissionQuestionFile = z.infer<typeof MissionQuestionFileSchema>;
/** What identifies a mission's questions: the tracker, the scope and the id, as for its run. */
export type MissionQuestionKey = MissionRunKey;
