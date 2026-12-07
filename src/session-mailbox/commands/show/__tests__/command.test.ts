import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentArtifact, agentArtifactKinds, agentArtifactMediaTypes, agentQuestion } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExitCodeError } from "../../../errors.js";
import { createAskCommand } from "../../ask/command.js";
import { createShowCommand } from "../command.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-show-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const freshLease = (root: string): void => {
  mkdirSync(join(root, "readers.d"), { recursive: true });
  writeFileSync(
    SessionMailbox.readerFile(root, "hooks-relay"),
    JSON.stringify({ reader: "hooks-relay", pid: 1, renewedAt: "2026-01-01T00:00:00.000Z", expiresAt: new Date(Date.now() + 60_000).toISOString() }),
  );
};
const mailboxOf = (root: string): SessionMailbox => new SessionMailbox({ root, sessionId: "s1" });
const outboxOf = (root: string): string[] => {
  try {
    return readdirSync(mailboxOf(root).outboxDirectory);
  } catch {
    return [];
  }
};
const fileIn = (root: string, name: string, contents: string | Uint8Array = "content"): string => {
  const path = join(root, name);
  writeFileSync(path, contents);
  return path;
};

const run = async (
  factory: typeof createShowCommand | typeof createAskCommand,
  root: string,
  args: string[],
  env: Record<string, string> = { CLAUDE_CODE_SESSION_ID: "s1" },
): Promise<{ out: unknown; code: number; message: string }> => {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const command = factory({ env: { ...env, AGENTIC_STATE_DIR: root }, home: root, getHost: () => "claude" });
  let code = 0;
  let message = "";
  try {
    await command.parseAsync(args, { from: "user" });
  } catch (error) {
    if (!(error instanceof ExitCodeError)) throw error;
    code = error.exitCode;
    message = error.message;
  }
  const text = write.mock.calls.map(([chunk]) => String(chunk)).join("").trim();
  write.mockRestore();
  return { out: text === "" ? undefined : JSON.parse(text), code, message };
};
const show = (root: string, args: string[], env?: Record<string, string>) => run(createShowCommand, root, args, env);
const ask = (root: string, args: string[]) => run(createAskCommand, root, args);

const envelopeOf = (root: string, name: string) => {
  const file = readdirSync(mailboxOf(root).outboxDirectory).find((entry) => JSON.parse(readFileSync(join(mailboxOf(root).outboxDirectory, entry), "utf-8")).payload.title === name);
  return agentArtifact.schema.parse(JSON.parse(readFileSync(join(mailboxOf(root).outboxDirectory, file ?? ""), "utf-8")));
};

const questionFile = (root: string, header = "Store"): string =>
  fileIn(root, `question-${header}.json`, JSON.stringify({ context: "Choosing.", questions: [{ question: `Which ${header}?`, header, options: [{ label: "A" }, { label: "B" }] }] }));

describe("show --file", () => {
  it("writes the content before a valid envelope and prints the artifact id", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const path = fileIn(root, "notes.md", "# Notes\n");
    const { out, code } = await show(root, ["--file", path, "--title", "Notes"]);
    expect(code).toBe(0);
    expect(out).toEqual({ route: "mailbox", artifactId: expect.any(String), version: 1 });
    const sha256 = createHash("sha256").update("# Notes\n").digest("hex");
    expect(readFileSync(mailboxOf(root).artifactFile(sha256), "utf-8")).toBe("# Notes\n");
    const envelope = envelopeOf(root, "Notes");
    expect(envelope.payload).toMatchObject({
      sessionId: "s1",
      artifactId: (out as { artifactId: string }).artifactId,
      version: 1,
      kind: "markdown",
      widths: ["wide"],
      variants: [{ content: { sha256, bytes: 8, mediaType: "text/markdown" } }],
    });
  });

  it.each([
    ["a.md", "markdown", "text/markdown"],
    ["a.html", "html", "text/html"],
    ["a.mmd", "mermaid", "text/vnd.mermaid"],
    ["a.mermaid", "mermaid", "text/vnd.mermaid"],
    ["a.png", "image", "image/png"],
    ["a.jpg", "image", "image/jpeg"],
    ["a.webp", "image", "image/webp"],
    ["a.svg", "image", "image/svg+xml"],
  ] as const)("maps %s to %s and %s", async (name, kind, mediaType) => {
    expect(agentArtifactKinds).toContain(kind);
    expect(agentArtifactMediaTypes).toContain(mediaType);
    const root = temporaryRoot();
    freshLease(root);
    const { code } = await show(root, ["--file", fileIn(root, name, new Uint8Array([1, 2, 3])), "--title", "T"]);
    expect(code).toBe(0);
    const envelope = envelopeOf(root, "T");
    expect(envelope.payload.kind).toBe(kind);
    expect(envelope.payload.variants[0]?.content.mediaType).toBe(mediaType);
  });

  it("fails with a named error on an unsupported extension and writes nothing", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { code, message } = await show(root, ["--file", fileIn(root, "a.pdf"), "--title", "T"]);
    expect(code).toBe(3);
    expect(message).toContain("Unsupported artifact file extension");
    expect(outboxOf(root)).toEqual([]);
  });

  it("honors --width", async () => {
    const root = temporaryRoot();
    freshLease(root);
    await show(root, ["--file", fileIn(root, "a.md"), "--title", "T", "--width", "compact"]);
    expect(envelopeOf(root, "T").payload.widths).toEqual(["compact"]);
  });

  it("requires a title for the first version", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { code, message } = await show(root, ["--file", fileIn(root, "a.md")]);
    expect(code).toBe(3);
    expect(message).toContain("--title");
  });

  it("publishes the next version with the same artifact id", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const first = (await show(root, ["--file", fileIn(root, "a.md", "one"), "--title", "Plan"])).out as { artifactId: string };
    const second = await show(root, ["--artifact", first.artifactId, "--file", fileIn(root, "b.md", "two")]);
    expect(second.out).toEqual({ route: "mailbox", artifactId: first.artifactId, version: 2 });
    const versions = outboxOf(root).map((name) => agentArtifact.schema.parse(JSON.parse(readFileSync(join(mailboxOf(root).outboxDirectory, name), "utf-8"))).payload);
    expect(versions.map((payload) => [payload.artifactId, payload.version, payload.title]).sort()).toEqual([
      [first.artifactId, 1, "Plan"],
      [first.artifactId, 2, "Plan"],
    ]);
  });

  it("refuses a revision of an artifact this session never showed, or of another kind", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const unknown = await show(root, ["--artifact", "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11", "--file", fileIn(root, "a.md")]);
    expect(unknown.code).toBe(3);
    const first = (await show(root, ["--file", fileIn(root, "a.md"), "--title", "Plan"])).out as { artifactId: string };
    const changed = await show(root, ["--artifact", first.artifactId, "--file", fileIn(root, "b.mmd")]);
    expect(changed.code).toBe(3);
    expect(changed.message).toContain("keeps its kind");
    expect(outboxOf(root)).toHaveLength(1);
  });

  it("names the host route and writes nothing when no reader holds a lease", async () => {
    const root = temporaryRoot();
    const path = fileIn(root, "a.md");
    const { out, code } = await show(root, ["--file", path, "--title", "T"]);
    expect(code).toBe(0);
    expect(out).toEqual({ route: "host", reason: "no-reader", path });
    expect(outboxOf(root)).toEqual([]);
  });

  it("names the host route when there is no session", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { out } = await show(root, ["--file", fileIn(root, "a.md"), "--title", "T"], {});
    expect(out).toMatchObject({ route: "host", reason: "no-session" });
  });
});

describe("ask --artifact", () => {
  const questionsIn = (root: string) =>
    outboxOf(root)
      .map((name) => JSON.parse(readFileSync(join(mailboxOf(root).outboxDirectory, name), "utf-8")))
      .filter((envelope) => envelope.kind === "agent.question")
      .map((envelope) => agentQuestion.schema.parse(envelope).payload);

  it("lists the artifact in the question and lets two questions share it", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const shown = (await show(root, ["--file", fileIn(root, "g.mmd", "graph TD; A-->B"), "--title", "Graph"])).out as { artifactId: string };
    expect((await ask(root, ["--file", questionFile(root, "One"), "--artifact", shown.artifactId])).code).toBe(0);
    expect((await ask(root, ["--file", questionFile(root, "Two"), "--artifact", shown.artifactId])).code).toBe(0);
    const questions = questionsIn(root);
    expect(questions).toHaveLength(2);
    for (const question of questions) expect(question.artifacts).toEqual([{ artifactId: shown.artifactId }]);
  });

  it("attaches more than one artifact with a repeated flag", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const one = (await show(root, ["--file", fileIn(root, "a.md"), "--title", "A"])).out as { artifactId: string };
    const two = (await show(root, ["--file", fileIn(root, "b.md"), "--title", "B"])).out as { artifactId: string };
    await ask(root, ["--file", questionFile(root), "--artifact", one.artifactId, "--artifact", two.artifactId]);
    expect(questionsIn(root)[0]?.artifacts).toEqual([{ artifactId: one.artifactId }, { artifactId: two.artifactId }]);
  });

  it("rejects an artifact id this session never showed before writing", async () => {
    const root = temporaryRoot();
    freshLease(root);
    const { code, message } = await ask(root, ["--file", questionFile(root), "--artifact", "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11"]);
    expect(code).toBe(3);
    expect(message).toContain("Unknown artifact");
    expect(outboxOf(root)).toEqual([]);
  });
});

describe("a corrupt artifact index", () => {
  const indexOf = (root: string): string => join(mailboxOf(root).sessionDirectory, ".flight-rules-artifacts.json");
  const corrupt = (root: string, text: string): void => {
    mkdirSync(mailboxOf(root).sessionDirectory, { recursive: true });
    writeFileSync(indexOf(root), text);
  };

  it.each([
    ["not JSON", "{not json"],
    ["schema-invalid", JSON.stringify({ "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11": { version: "one" } })],
  ])("fails show and ask with a named error and leaves a %s index untouched", async (_name, text) => {
    const root = temporaryRoot();
    freshLease(root);
    corrupt(root, text);
    const id = "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11";
    const shown = await show(root, ["--file", fileIn(root, "a.md"), "--title", "A", "--artifact", id]);
    expect(shown.code).toBe(3);
    expect(shown.message).toContain(indexOf(root));
    const asked = await ask(root, ["--file", questionFile(root), "--artifact", id]);
    expect(asked.code).toBe(3);
    expect(asked.message).toContain(indexOf(root));
    expect(readFileSync(indexOf(root), "utf-8")).toBe(text);
    expect(outboxOf(root)).toEqual([]);
  });

  it.each([
    ["not JSON", "{not json"],
    ["schema-invalid", JSON.stringify({ "6f1f7d5e-2d4c-4b0e-9a1a-3b6c1f0e8a11": { version: "one" } })],
  ])("also refuses a first version rather than overwrite a %s index, writing nothing", async (_name, text) => {
    const root = temporaryRoot();
    freshLease(root);
    corrupt(root, text);
    const { code, message } = await show(root, ["--file", fileIn(root, "a.md"), "--title", "A"]);
    expect(code).toBe(3);
    expect(message).toContain(indexOf(root));
    expect(readFileSync(indexOf(root), "utf-8")).toBe(text);
    expect(outboxOf(root)).toEqual([]);
    expect(existsSync(mailboxOf(root).artifactsDirectory)).toBe(false);
  });
});
