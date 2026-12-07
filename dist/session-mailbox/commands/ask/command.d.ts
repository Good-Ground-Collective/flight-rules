import { Command } from "commander";
import { z } from "zod";
import type { HostResolution } from "../../../flight-rules/flight-rules.js";
import type { NativeHost } from "../../../plugins/native-installation/native-installation.js";
import { type AnswerWaiter } from "../../answer-waiter/answer-waiter.js";
import { type ArtifactIndex } from "../../artifact-index/artifact-index.js";
import { type HostSession } from "../../host-session/host-session.js";
import { type MailboxRoute } from "../../mailbox-route/mailbox-route.js";
import { type QuestionSender } from "../../question-sender/question-sender.js";
declare const AskCommandPropsSchema: z.ZodObject<{
    getHost: z.ZodCustom<(resolution: HostResolution) => NativeHost, (resolution: HostResolution) => NativeHost>;
    env: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>>;
    home: z.ZodDefault<z.ZodString>;
    hostSession: z.ZodDefault<z.ZodCustom<HostSession, HostSession>>;
    route: z.ZodDefault<z.ZodCustom<MailboxRoute, MailboxRoute>>;
    sender: z.ZodDefault<z.ZodCustom<QuestionSender, QuestionSender>>;
    artifactIndex: z.ZodDefault<z.ZodCustom<ArtifactIndex, ArtifactIndex>>;
    waiter: z.ZodDefault<z.ZodCustom<AnswerWaiter, AnswerWaiter>>;
}, z.core.$strip>;
export type AskCommandProps = z.input<typeof AskCommandPropsSchema>;
/**
 * `ask` sends a question to the session mailbox when a session and a fresh
 * reader lease exist and prints its id at once; otherwise it names the
 * fallback route. `ask --wait` collects the outcome and `ask --withdraw`
 * gives the question up. Exit codes match `dash-hooks await`.
 */
export declare function createAskCommand(props: AskCommandProps): Command;
export {};
