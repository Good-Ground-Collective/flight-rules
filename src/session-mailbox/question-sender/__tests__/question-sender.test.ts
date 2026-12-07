import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentAnswer, agentQuestion } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { afterEach, describe, expect, it } from "vitest";
import { MailboxQuestionSender, QuestionFileSchema } from "../question-sender.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-sender-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const question = QuestionFileSchema.parse({
  context: "Choosing a store.",
  questions: [{ question: "Which store?", header: "Store", options: [{ label: "Memory" }, { label: "Disk" }] }],
});

describe("MailboxQuestionSender", () => {
  const sender = new MailboxQuestionSender();

  it("writes a valid agent.question to the session outbox at mode 0600", () => {
    const root = temporaryRoot();
    const id = sender.send({ root, sessionId: "s1", harness: "claude-code", question });
    const file = new SessionMailbox({ root, sessionId: "s1" }).outboxFile(id);
    const envelope = agentQuestion.schema.parse(JSON.parse(readFileSync(file, "utf-8")));
    expect(envelope.id).toBe(id);
    expect(envelope.payload).toMatchObject({ sessionId: "s1", harness: "claude-code", blocking: true });
    expect(envelope.payload).not.toHaveProperty("terminalOnly");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(new SessionMailbox({ root, sessionId: "s1" }).outboxDirectory)).toEqual([`${id}.json`]);
  });

  it("writes a valid withdrawn agent.answer with reason agent", () => {
    const root = temporaryRoot();
    const questionId = "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11";
    sender.withdraw({ root, sessionId: "s1", questionId });
    const directory = new SessionMailbox({ root, sessionId: "s1" }).outboxDirectory;
    const [name] = readdirSync(directory);
    const envelope = agentAnswer.schema.parse(JSON.parse(readFileSync(join(directory, name ?? ""), "utf-8")));
    expect(envelope.payload).toMatchObject({ questionId, outcome: "withdrawn", reason: "agent", answers: [] });
  });
});
