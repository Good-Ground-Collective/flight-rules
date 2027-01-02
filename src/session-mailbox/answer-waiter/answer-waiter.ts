import { agentAnswer, type AgentAnswer } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { AtomicFiles } from "../../shared/atomic-files/atomic-files.js";
import { LocalAtomicFiles } from "../../shared/atomic-files/local-atomic-files.js";

const WaitPropsSchema = z.object({
  root: z.string().min(1).describe("The mailbox root"),
  sessionId: z.string().min(1),
  questionId: z.uuid(),
  timeoutSeconds: z.number().min(0).default(3600).describe("How long to wait; the default matches `dash-hooks await`"),
});
export type WaitProps = z.input<typeof WaitPropsSchema>;

export type WaitResult =
  | { status: "settled"; answer: AgentAnswer }
  | { status: "timeout" }
  | { status: "failed"; message: string };

export interface AnswerWaiter {
  wait(props: WaitProps): Promise<WaitResult>;
}

/**
 * Polls the answer file computed from the question id until it appears or the
 * timeout passes. A settled answer file is deleted once read; a timeout
 * deletes nothing, so a later wait still collects the answer.
 */
export class PollingAnswerWaiter implements AnswerWaiter {
  private readonly files: AtomicFiles;
  private readonly intervalMs: number;

  constructor(props: { files?: AtomicFiles; intervalMs?: number } = {}) {
    this.files = props.files ?? new LocalAtomicFiles();
    this.intervalMs = props.intervalMs ?? 1000;
  }

  async wait(props: WaitProps): Promise<WaitResult> {
    const parsed = WaitPropsSchema.parse(props);
    const mailbox = new SessionMailbox({ root: parsed.root, sessionId: parsed.sessionId });
    const file = mailbox.answerFile(parsed.questionId);
    const deadline = Date.now() + parsed.timeoutSeconds * 1000;
    for (;;) {
      const raw = this.files.read(file);
      if (raw !== undefined) return this.settle(file, raw, parsed.questionId);
      const remaining = deadline - Date.now();
      if (remaining <= 0) return { status: "timeout" };
      await sleep(Math.min(this.intervalMs, remaining));
    }
  }

  private settle(file: string, raw: string, questionId: string): WaitResult {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return { status: "failed", message: `Answer file ${file} is not valid JSON` };
    }
    const parsed = agentAnswer.schema.safeParse(json);
    if (!parsed.success) return { status: "failed", message: `Answer file ${file} is not a valid agent.answer: ${parsed.error.message}` };
    if (parsed.data.payload.questionId !== questionId) return { status: "failed", message: `Answer file ${file} answers a different question` };
    this.files.remove(file);
    return { status: "settled", answer: parsed.data };
  }
}

export const answerWaiter: AnswerWaiter = new PollingAnswerWaiter();
