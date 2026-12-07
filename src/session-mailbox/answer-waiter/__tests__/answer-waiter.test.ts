import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { afterEach, describe, expect, it } from "vitest";
import { PollingAnswerWaiter } from "../answer-waiter.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-waiter-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const questionId = "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11";
const answerEnvelope = (outcome: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({
    schemaVersion: "1.1",
    kind: "agent.answer",
    id: "0b9f6c2e-7c1a-4d55-8f33-5a2d9e4b7c10",
    emittedAt: "2026-12-07T10:00:00.000Z",
    payload: { questionId, sessionId: "s1", outcome, answeredIn: "dash", answers: [], ...extra },
  });
const place = (root: string, contents: string): string => {
  const file = new SessionMailbox({ root, sessionId: "s1" }).answerFile(questionId);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, contents);
  return file;
};

describe("PollingAnswerWaiter", () => {
  const waiter = new PollingAnswerWaiter({ intervalMs: 10 });

  it("collects an answer and deletes the file", async () => {
    const root = temporaryRoot();
    const file = place(root, answerEnvelope("answered", { answers: [{ question: "Which store?", selected: ["Disk"] }] }));
    const result = await waiter.wait({ root, sessionId: "s1", questionId, timeoutSeconds: 1 });
    expect(result).toMatchObject({ status: "settled", answer: { payload: { outcome: "answered" } } });
    expect(existsSync(file)).toBe(false);
  });

  it("returns a refusal at once instead of waiting", async () => {
    const root = temporaryRoot();
    place(root, answerEnvelope("refused", { issues: [{ path: "", message: "invalid" }] }));
    const result = await waiter.wait({ root, sessionId: "s1", questionId, timeoutSeconds: 60 });
    expect(result).toMatchObject({ status: "settled", answer: { payload: { outcome: "refused" } } });
  });

  it("times out leaving the question open, then collects on a second wait", async () => {
    const root = temporaryRoot();
    expect(await waiter.wait({ root, sessionId: "s1", questionId, timeoutSeconds: 0 })).toEqual({ status: "timeout" });
    place(root, answerEnvelope("answered"));
    expect(await waiter.wait({ root, sessionId: "s1", questionId, timeoutSeconds: 0 })).toMatchObject({ status: "settled" });
  });

  it("picks up an answer that arrives while waiting", async () => {
    const root = temporaryRoot();
    setTimeout(() => place(root, answerEnvelope("answered")), 30);
    expect(await waiter.wait({ root, sessionId: "s1", questionId, timeoutSeconds: 5 })).toMatchObject({ status: "settled" });
  });

  it("fails on an unparseable answer and keeps the file", async () => {
    const root = temporaryRoot();
    const file = place(root, "not json");
    expect(await waiter.wait({ root, sessionId: "s1", questionId, timeoutSeconds: 0 })).toMatchObject({ status: "failed" });
    expect(existsSync(file)).toBe(true);
  });
});
