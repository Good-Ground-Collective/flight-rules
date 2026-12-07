import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { agentAnswer, agentQuestion } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExitCodeError } from "../../../errors.js";
import { PollingAnswerWaiter } from "../../../answer-waiter/answer-waiter.js";
import { createAskCommand, type AskCommandProps } from "../command.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-ask-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const questionId = "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11";
const questionFile = (root: string, extra: Record<string, unknown> = {}): string => {
  const path = join(root, "question.json");
  writeFileSync(
    path,
    JSON.stringify({
      context: "Choosing a store.",
      questions: [{ question: "Which store?", header: "Store", options: [{ label: "Memory" }, { label: "Disk" }] }],
      ...extra,
    }),
  );
  return path;
};
const withLease = (root: string, expiresAt: string): void => {
  mkdirSync(join(root, "readers.d"), { recursive: true });
  writeFileSync(
    SessionMailbox.readerFile(root, "hooks-relay"),
    JSON.stringify({ reader: "hooks-relay", pid: 1, renewedAt: "2026-01-01T00:00:00.000Z", expiresAt }),
  );
};
const freshLease = (root: string): void => withLease(root, new Date(Date.now() + 60_000).toISOString());
const outboxOf = (root: string): string[] => {
  const directory = new SessionMailbox({ root, sessionId: "s1" }).outboxDirectory;
  try {
    return readdirSync(directory);
  } catch {
    return [];
  }
};
const answer = (root: string, outcome: string, extra: Record<string, unknown> = {}): void => {
  const file = new SessionMailbox({ root, sessionId: "s1" }).answerFile(questionId);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({
      schemaVersion: "1.1",
      kind: "agent.answer",
      id: "0b9f6c2e-7c1a-4d55-8f33-5a2d9e4b7c10",
      emittedAt: "2026-12-07T10:00:00.000Z",
      payload: { questionId, sessionId: "s1", outcome, answeredIn: "dash", answers: [], ...extra },
    }),
  );
};

const run = async (
  root: string,
  args: string[],
  env: Record<string, string> = { CLAUDE_CODE_SESSION_ID: "s1" },
  getHost: AskCommandProps["getHost"] = ({ sessionHost } = {}) => sessionHost ?? "claude",
): Promise<{ out: unknown; code: number }> => {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const command = createAskCommand({
    getHost,
    env: { ...env, AGENTIC_STATE_DIR: root },
    home: root,
    waiter: new PollingAnswerWaiter({ intervalMs: 5 }),
  });
  let code = 0;
  try {
    await command.parseAsync(args, { from: "user" });
  } catch (error) {
    if (!(error instanceof ExitCodeError)) throw error;
    code = error.exitCode;
  }
  const text = write.mock.calls.map(([chunk]) => String(chunk)).join("").trim();
  write.mockRestore();
  return { out: text === "" ? undefined : JSON.parse(text), code };
};

describe("ask --file", () => {
  it("writes the question and prints the mailbox route with a fresh lease", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { out, code } = await run(root, ["--file", questionFile(root)]);
    expect(code).toBe(0);
    expect(out).toMatchObject({ route: "mailbox", id: expect.any(String) });
    const id = (out as { id: string }).id;
    const file = new SessionMailbox({ root, sessionId: "s1" }).outboxFile(id);
    const envelope = agentQuestion.schema.parse(JSON.parse(readFileSync(file, "utf-8")));
    expect(envelope.payload).toMatchObject({ sessionId: "s1", harness: "claude-code" });
  });

  it.each([
    ["CLAUDE_CODE_SESSION_ID", "claude-code"],
    ["CODEX_SESSION_ID", "codex"],
  ])("names the harness for the host whose %s supplied the session", async (variable, harness) => {
    const root = temporaryRoot();
    freshLease(root);
    const { out } = await run(root, ["--file", questionFile(root)], { [variable]: "s1" });
    const file = new SessionMailbox({ root, sessionId: "s1" }).outboxFile((out as { id: string }).id);
    expect(agentQuestion.schema.parse(JSON.parse(readFileSync(file, "utf-8"))).payload.harness).toBe(harness);
  });

  it("lets the resolver's host win over the session's host", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { out } = await run(root, ["--file", questionFile(root)], { CLAUDE_CODE_SESSION_ID: "s1" }, () => "codex");
    const file = new SessionMailbox({ root, sessionId: "s1" }).outboxFile((out as { id: string }).id);
    expect(agentQuestion.schema.parse(JSON.parse(readFileSync(file, "utf-8"))).payload.harness).toBe("codex");
  });

  it("falls to the resolver's own default when the session came from --session", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const seen: unknown[] = [];
    const { out } = await run(root, ["--file", questionFile(root), "--session", "s1"], {}, (resolution) => {
      seen.push(resolution);
      return "codex";
    });
    expect(seen).toEqual([{ sessionHost: undefined }]);
    const file = new SessionMailbox({ root, sessionId: "s1" }).outboxFile((out as { id: string }).id);
    expect(agentQuestion.schema.parse(JSON.parse(readFileSync(file, "utf-8"))).payload.harness).toBe("codex");
  });

  it("writes nothing and names no-reader with no lease or an expired one", async () => {
    const root = temporaryRoot();
    expect((await run(root, ["--file", questionFile(root)])).out).toEqual({ route: "host", reason: "no-reader" });
    withLease(root, "2020-01-01T00:00:00.000Z");
    expect((await run(root, ["--file", questionFile(root)])).out).toEqual({ route: "host", reason: "no-reader" });
    expect(outboxOf(root)).toEqual([]);
  });

  it("writes nothing and names no-session without a session id", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { out } = await run(root, ["--file", questionFile(root)], { CODEX_THREAD_ID: "child" });
    expect(out).toEqual({ route: "host", reason: "no-session" });
    expect(outboxOf(root)).toEqual([]);
  });

  it("prints route terminal when the file says terminalOnly and no mailbox is available", async () => {
    const root = temporaryRoot();
    const { out } = await run(root, ["--file", questionFile(root, { terminalOnly: true })]);
    expect(out).toEqual({ route: "terminal", reason: "no-reader" });
  });

  it("still uses the mailbox for a terminalOnly question when a reader is present", async () => {
    const root = temporaryRoot();
    freshLease(root);
    expect((await run(root, ["--file", questionFile(root, { terminalOnly: true })])).out).toMatchObject({ route: "mailbox" });
  });

  it("takes the session from --session over the environment", async () => {
    const root = temporaryRoot();
    freshLease(root);
    await run(root, ["--file", questionFile(root), "--session", "other"]);
    expect(outboxOf(root)).toEqual([]);
    expect(readdirSync(new SessionMailbox({ root, sessionId: "other" }).outboxDirectory)).toHaveLength(1);
  });

  it("exits 3 for an invalid question file", async () => {
    const root = temporaryRoot();
    const bad = join(root, "bad.json");
    writeFileSync(bad, JSON.stringify({ context: "x", questions: [] }));
    expect((await run(root, ["--file", bad])).code).toBe(3);
  });
});

describe("ask with the process environment", () => {
  it("reads the session and mailbox root from process.env by default", async () => {
    const root = temporaryRoot();
    freshLease(root);
    vi.stubEnv("CLAUDE_CODE_SESSION_ID", "s1");
    vi.stubEnv("AGENTIC_STATE_DIR", root);
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await createAskCommand({ getHost: () => "codex" }).parseAsync(["--file", questionFile(root)], { from: "user" });
    expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toMatchObject({ route: "mailbox" });
    vi.unstubAllEnvs();
  });
});

describe("ask --wait", () => {
  it.each([
    ["answered", {}, 0],
    ["withdrawn", { reason: "agent" }, 4],
    ["cancelled", {}, 4],
    ["refused", { issues: [{ path: "", message: "invalid" }] }, 5],
  ])("exits for %s", async (outcome, extra, expected) => {
    const root = temporaryRoot();
    answer(root, outcome, extra);
    const { out, code } = await run(root, ["--wait", questionId, "--timeout", "1"]);
    expect(code).toBe(expected);
    expect(out).toMatchObject({ id: questionId, outcome });
  });

  it("prints the refusal reasons", async () => {
    const root = temporaryRoot();
    answer(root, "refused", { issues: [{ path: "questions.0", message: "too long" }] });
    expect((await run(root, ["--wait", questionId])).out).toMatchObject({ issues: [{ path: "questions.0", message: "too long" }] });
  });

  it("exits 2 on timeout and a second wait still collects", async () => {
    const root = temporaryRoot();
    expect(await run(root, ["--wait", questionId, "--timeout", "0"])).toEqual({ out: { id: questionId, outcome: "timeout" }, code: 2 });
    answer(root, "answered", { answers: [{ question: "Which store?", selected: ["Disk"] }] });
    const second = await run(root, ["--wait", questionId, "--timeout", "0"]);
    expect(second.code).toBe(0);
    expect(second.out).toMatchObject({ outcome: "answered", answers: [{ selected: ["Disk"] }] });
  });
});

describe("ask --withdraw", () => {
  it("writes a withdrawn agent.answer with reason agent", async () => {
    const root = temporaryRoot();
    const { code } = await run(root, ["--withdraw", questionId]);
    expect(code).toBe(0);
    const directory = new SessionMailbox({ root, sessionId: "s1" }).outboxDirectory;
    const [name] = readdirSync(directory);
    const envelope = agentAnswer.schema.parse(JSON.parse(readFileSync(join(directory, name ?? ""), "utf-8")));
    expect(envelope.payload).toMatchObject({ questionId, outcome: "withdrawn", reason: "agent" });
  });
});

describe("ask usage errors", () => {
  it("exits 3 for no mode, two modes, a bad id and an unreadable file", async () => {
    const root = temporaryRoot();
    for (const args of [[], ["--wait", questionId, "--withdraw", questionId], ["--wait", "nope"], ["--file", join(root, "missing.json")]]) {
      expect((await run(root, args)).code).toBe(3);
    }
  });

  it("exits 3 for --wait without a session id", async () => {
    expect((await run(temporaryRoot(), ["--wait", questionId], {})).code).toBe(3);
  });
});
