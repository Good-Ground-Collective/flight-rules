import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { artifactComment } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCommentsCommand } from "../command.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-comments-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const artifactId = "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11";
const ids = {"later": "00000000-0000-4000-8000-000000000002", "earlier": "00000000-0000-4000-8000-000000000001", "one": "00000000-0000-4000-8000-000000000011", "two": "00000000-0000-4000-8000-000000000012", "good": "00000000-0000-4000-8000-000000000021"} as const;
const questionId = "0a1b2c3d-2d4c-4b0e-9a1a-3b6c1f0e8a22";

const writeComment = (root: string, id: string, emittedAt: string, extra: Record<string, unknown> = {}): string => {
  const mailbox = new SessionMailbox({ root, sessionId: "s1" });
  mkdirSync(mailbox.inboxDirectory, { recursive: true });
  const file = mailbox.commentFile(id);
  const envelope = artifactComment.schema.parse({
    schemaVersion: artifactComment.version,
    kind: artifactComment.kind,
    id,
    emittedAt,
    payload: { sessionId: "s1", artifactId, artifactVersion: 1, body: `Comment ${id}`, author: { displayName: "Reviewer" }, ...extra },
  });
  writeFileSync(file, JSON.stringify(envelope));
  return file;
};

const run = async (root: string, args: string[], env: Record<string, string> = {}): Promise<{ out: unknown; err: string }> => {
  const out: string[] = [];
  const err: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (out.push(String(chunk)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => (err.push(String(chunk)), true));
  const command = createCommentsCommand({ env: { AGENTIC_STATE_DIR: root, ...env }, home: root });
  await command.parseAsync(args, { from: "user" });
  vi.restoreAllMocks();
  return { out: JSON.parse(out.join("")), err: err.join("") };
};

describe("flight-rules comments", () => {
  it("lists comments oldest first with their optional fields", async () => {
    const root = temporaryRoot();
    writeComment(root, ids.later, "2026-01-02T00:00:00.000Z");
    writeComment(root, ids.earlier, "2026-01-01T00:00:00.000Z", { questionId });

    const { out } = await run(root, ["--session", "s1"]);

    expect(out).toMatchObject({ route: "mailbox", comments: [{ id: ids.earlier, artifactId, questionId, body: `Comment ${ids.earlier}` }, { id: ids.later }] });
    expect((out as { comments: Record<string, unknown>[] }).comments[1]).not.toHaveProperty("questionId");
  });

  it("reads the session id from the environment", async () => {
    const root = temporaryRoot();
    writeComment(root, ids.one, "2026-01-01T00:00:00.000Z");

    const { out } = await run(root, [], { CLAUDE_CODE_SESSION_ID: "s1" });

    expect(out).toMatchObject({ route: "mailbox", comments: [{ id: ids.one }] });
  });

  it("lists nothing when the session has no inbox", async () => {
    const { out } = await run(temporaryRoot(), ["--session", "s1"]);

    expect(out).toEqual({ route: "mailbox", comments: [] });
  });

  it("--handled deletes the comment file so it is not listed again", async () => {
    const root = temporaryRoot();
    const file = writeComment(root, ids.one, "2026-01-01T00:00:00.000Z");
    writeComment(root, ids.two, "2026-01-02T00:00:00.000Z");

    await run(root, ["--session", "s1", "--handled", ids.one]);
    const again = await run(root, ["--session", "s1"]);

    expect(existsSync(file)).toBe(false);
    expect(again.out).toMatchObject({ comments: [{ id: ids.two }] });
  });

  it("--handled on a comment that is already gone is a no-op", async () => {
    const { out } = await run(temporaryRoot(), ["--session", "s1", "--handled", "missing"]);

    expect(out).toEqual({ id: "missing", handled: true });
  });

  it("skips a malformed comment with a warning on stderr", async () => {
    const root = temporaryRoot();
    writeComment(root, ids.good, "2026-01-01T00:00:00.000Z");
    const mailbox = new SessionMailbox({ root, sessionId: "s1" });
    writeFileSync(mailbox.commentFile("broken"), "{not json");
    writeFileSync(mailbox.commentFile("wrong"), JSON.stringify({ kind: "artifact.comment" }));
    writeFileSync(join(mailbox.inboxDirectory, ".hidden.comment.json"), "{}");

    const { out, err } = await run(root, ["--session", "s1"]);

    expect(out).toMatchObject({ comments: [{ id: ids.good }] });
    expect((out as { comments: unknown[] }).comments).toHaveLength(1);
    expect(err).toContain("broken.comment.json");
    expect(err).toContain("wrong.comment.json");
    expect(err).not.toContain(".hidden");
  });

  it("skips a comment whose file name is not its envelope id", async () => {
    const root = temporaryRoot();
    const file = writeComment(root, ids.good, "2026-01-01T00:00:00.000Z");
    const mailbox = new SessionMailbox({ root, sessionId: "s1" });
    renameSync(file, mailbox.commentFile("renamed"));

    const { out, err } = await run(root, ["--session", "s1"]);

    expect(out).toEqual({ route: "mailbox", comments: [] });
    expect(err).toContain("renamed.comment.json");
    expect(err).toContain("file name does not match the comment id");
  });

  it("names the host route when there is no session id", async () => {
    const { out } = await run(temporaryRoot(), []);

    expect(out).toEqual({ route: "host", reason: "no-session", comments: [] });
  });
});
