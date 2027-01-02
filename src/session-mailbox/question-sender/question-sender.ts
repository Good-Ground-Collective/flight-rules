import { randomUUID } from "node:crypto";
import { agentAnswer, agentQuestion } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
import { LocalAtomicFiles } from "../../shared/atomic-files/local-atomic-files.js";

/** The question file a skill writes: the question payload minus what `ask` fills in, plus the terminal hint. */
export const QuestionFileSchema = agentQuestion.payload
  .omit({ sessionId: true, harness: true, blocking: true })
  .extend({
    blocking: z.boolean().default(true).describe("False when the agent continues on its own judgment instead of waiting"),
    terminalOnly: z.boolean().default(false).describe("True when the host has no question mechanism, so an unreachable mailbox falls back to terminal text"),
  });
export type QuestionFile = z.infer<typeof QuestionFileSchema>;

const MailboxTargetSchema = z.object({
  root: z.string().min(1).describe("The mailbox root"),
  sessionId: z.string().min(1),
});

const SendPropsSchema = MailboxTargetSchema.extend({
  harness: z.string().min(1).describe("`claude-code` or `codex`"),
  question: QuestionFileSchema,
});
export type SendQuestionProps = z.input<typeof SendPropsSchema>;

const WithdrawPropsSchema = MailboxTargetSchema.extend({
  questionId: z.uuid(),
});
export type WithdrawQuestionProps = z.input<typeof WithdrawPropsSchema>;

export interface QuestionSender {
  /** Writes an `agent.question` to the session outbox and returns its id. */
  send(props: SendQuestionProps): string;
  /** Writes an `agent.answer` with outcome `withdrawn` and reason `agent` to the session outbox. */
  withdraw(props: WithdrawQuestionProps): void;
}

/** Each outbox file appears whole, so a reader never sees half a message. */
export class MailboxQuestionSender implements QuestionSender {
  private readonly files: AtomicFiles;

  constructor(props: { files?: AtomicFiles } = {}) {
    this.files = props.files ?? new LocalAtomicFiles();
  }

  send(props: SendQuestionProps): string {
    const parsed = SendPropsSchema.parse(props);
    const payload = QuestionFileSchema.omit({ terminalOnly: true }).parse(parsed.question);
    const id = randomUUID();
    const envelope = agentQuestion.schema.parse({
      schemaVersion: agentQuestion.version,
      kind: agentQuestion.kind,
      id,
      emittedAt: new Date().toISOString(),
      payload: { ...payload, sessionId: parsed.sessionId, harness: parsed.harness },
    });
    const mailbox = new SessionMailbox({ root: parsed.root, sessionId: parsed.sessionId });
    this.files.write(mailbox.outboxFile(id), JSON.stringify(envelope, null, 2) + "\n");
    return id;
  }

  withdraw(props: WithdrawQuestionProps): void {
    const parsed = WithdrawPropsSchema.parse(props);
    const id = randomUUID();
    const envelope = agentAnswer.schema.parse({
      schemaVersion: agentAnswer.version,
      kind: agentAnswer.kind,
      id,
      emittedAt: new Date().toISOString(),
      payload: {
        questionId: parsed.questionId,
        sessionId: parsed.sessionId,
        outcome: "withdrawn",
        reason: "agent",
        answeredIn: "terminal",
        answers: [],
      },
    });
    const mailbox = new SessionMailbox({ root: parsed.root, sessionId: parsed.sessionId });
    this.files.write(mailbox.outboxFile(id), JSON.stringify(envelope, null, 2) + "\n");
  }
}

export const questionSender: QuestionSender = new MailboxQuestionSender();
