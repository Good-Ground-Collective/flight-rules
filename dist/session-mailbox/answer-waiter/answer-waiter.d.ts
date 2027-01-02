import { type AgentAnswer } from "@good-ground-collective/agentic-communication-standards";
import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
declare const WaitPropsSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
    questionId: z.ZodUUID;
    timeoutSeconds: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export type WaitProps = z.input<typeof WaitPropsSchema>;
export type WaitResult = {
    status: "settled";
    answer: AgentAnswer;
} | {
    status: "timeout";
} | {
    status: "failed";
    message: string;
};
export interface AnswerWaiter {
    wait(props: WaitProps): Promise<WaitResult>;
}
/**
 * Polls the answer file computed from the question id until it appears or the
 * timeout passes. A settled answer file is deleted once read; a timeout
 * deletes nothing, so a later wait still collects the answer.
 */
export declare class PollingAnswerWaiter implements AnswerWaiter {
    private readonly files;
    private readonly intervalMs;
    constructor(props?: {
        files?: AtomicFiles;
        intervalMs?: number;
    });
    wait(props: WaitProps): Promise<WaitResult>;
    private settle;
}
export declare const answerWaiter: AnswerWaiter;
export {};
