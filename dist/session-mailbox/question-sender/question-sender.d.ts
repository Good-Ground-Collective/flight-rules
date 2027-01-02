import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
/** The question file a skill writes: the question payload minus what `ask` fills in, plus the terminal hint. */
export declare const QuestionFileSchema: z.ZodObject<{
    context: z.ZodString;
    permission: z.ZodOptional<z.ZodObject<{
        tool: z.ZodString;
        command: z.ZodString;
        cwd: z.ZodString;
        reason: z.ZodOptional<z.ZodString>;
        expiresAt: z.ZodISODateTime;
    }, z.core.$strip>>;
    actions: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        url: z.ZodString;
    }, z.core.$strip>>>;
    agentId: z.ZodOptional<z.ZodString>;
    questions: z.ZodArray<z.ZodObject<{
        question: z.ZodString;
        header: z.ZodString;
        multiSelect: z.ZodDefault<z.ZodBoolean>;
        options: z.ZodArray<z.ZodObject<{
            label: z.ZodString;
            description: z.ZodOptional<z.ZodString>;
            preview: z.ZodOptional<z.ZodString>;
            variant: z.ZodOptional<z.ZodObject<{
                artifactId: z.ZodUUID;
                key: z.ZodString;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
        keepDecision: z.ZodOptional<z.ZodBoolean>;
        recommended: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
    links: z.ZodOptional<z.ZodObject<{
        repository: z.ZodOptional<z.ZodString>;
        branch: z.ZodOptional<z.ZodString>;
        ticket: z.ZodOptional<z.ZodString>;
        epic: z.ZodOptional<z.ZodString>;
        initiative: z.ZodOptional<z.ZodString>;
        pullRequest: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
    artifacts: z.ZodOptional<z.ZodArray<z.ZodObject<{
        artifactId: z.ZodUUID;
    }, z.core.$strip>>>;
    to: z.ZodOptional<z.ZodString>;
    toolUseId: z.ZodOptional<z.ZodString>;
    blocking: z.ZodDefault<z.ZodBoolean>;
    terminalOnly: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export type QuestionFile = z.infer<typeof QuestionFileSchema>;
declare const SendPropsSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
    harness: z.ZodString;
    question: z.ZodObject<{
        context: z.ZodString;
        permission: z.ZodOptional<z.ZodObject<{
            tool: z.ZodString;
            command: z.ZodString;
            cwd: z.ZodString;
            reason: z.ZodOptional<z.ZodString>;
            expiresAt: z.ZodISODateTime;
        }, z.core.$strip>>;
        actions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            label: z.ZodString;
            url: z.ZodString;
        }, z.core.$strip>>>;
        agentId: z.ZodOptional<z.ZodString>;
        questions: z.ZodArray<z.ZodObject<{
            question: z.ZodString;
            header: z.ZodString;
            multiSelect: z.ZodDefault<z.ZodBoolean>;
            options: z.ZodArray<z.ZodObject<{
                label: z.ZodString;
                description: z.ZodOptional<z.ZodString>;
                preview: z.ZodOptional<z.ZodString>;
                variant: z.ZodOptional<z.ZodObject<{
                    artifactId: z.ZodUUID;
                    key: z.ZodString;
                }, z.core.$strip>>;
            }, z.core.$strip>>;
            keepDecision: z.ZodOptional<z.ZodBoolean>;
            recommended: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        links: z.ZodOptional<z.ZodObject<{
            repository: z.ZodOptional<z.ZodString>;
            branch: z.ZodOptional<z.ZodString>;
            ticket: z.ZodOptional<z.ZodString>;
            epic: z.ZodOptional<z.ZodString>;
            initiative: z.ZodOptional<z.ZodString>;
            pullRequest: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        artifacts: z.ZodOptional<z.ZodArray<z.ZodObject<{
            artifactId: z.ZodUUID;
        }, z.core.$strip>>>;
        to: z.ZodOptional<z.ZodString>;
        toolUseId: z.ZodOptional<z.ZodString>;
        blocking: z.ZodDefault<z.ZodBoolean>;
        terminalOnly: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>;
}, z.core.$strip>;
export type SendQuestionProps = z.input<typeof SendPropsSchema>;
declare const WithdrawPropsSchema: z.ZodObject<{
    root: z.ZodString;
    sessionId: z.ZodString;
    questionId: z.ZodUUID;
}, z.core.$strip>;
export type WithdrawQuestionProps = z.input<typeof WithdrawPropsSchema>;
export interface QuestionSender {
    /** Writes an `agent.question` to the session outbox and returns its id. */
    send(props: SendQuestionProps): string;
    /** Writes an `agent.answer` with outcome `withdrawn` and reason `agent` to the session outbox. */
    withdraw(props: WithdrawQuestionProps): void;
}
/** Each outbox file appears whole, so a reader never sees half a message. */
export declare class MailboxQuestionSender implements QuestionSender {
    private readonly files;
    constructor(props?: {
        files?: AtomicFiles;
    });
    send(props: SendQuestionProps): string;
    withdraw(props: WithdrawQuestionProps): void;
}
export declare const questionSender: QuestionSender;
export {};
