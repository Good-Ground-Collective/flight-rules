import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { Command } from "commander";
import { z } from "zod";
import type { HostResolution } from "../../../flight-rules/flight-rules.js";
import type { NativeHost } from "../../../plugins/native-installation/native-installation.js";
import { PollingAnswerWaiter, type AnswerWaiter } from "../../answer-waiter/answer-waiter.js";
import { FileArtifactIndex, type ArtifactIndex } from "../../artifact-index/artifact-index.js";
import { AskUsageError, ExitCodeError } from "../../errors.js";
import { EnvHostSession, type HostSession } from "../../host-session/host-session.js";
import { LeaseMailboxRoute, type MailboxRoute } from "../../mailbox-route/mailbox-route.js";
import { MailboxQuestionSender, QuestionFileSchema, type QuestionSender } from "../../question-sender/question-sender.js";

const AskOptionsSchema = z.object({
  file: z.string().optional(),
  session: z.string().optional(),
  wait: z.uuid("--wait takes a question id").optional(),
  withdraw: z.uuid("--withdraw takes a question id").optional(),
  artifact: z.array(z.uuid("--artifact takes an artifact id")).default([]),
  timeout: z.coerce.number("--timeout takes a number of seconds").min(0).optional(),
});

const AskCommandPropsSchema = z.object({
  getHost: z.custom<(resolution: HostResolution) => NativeHost>((value) => typeof value === "function").describe("The services' host resolver, which names the harness on the envelope"),
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
  hostSession: z.custom<HostSession>().default(() => new EnvHostSession()),
  route: z.custom<MailboxRoute>().default(() => new LeaseMailboxRoute()),
  sender: z.custom<QuestionSender>().default(() => new MailboxQuestionSender()),
  artifactIndex: z.custom<ArtifactIndex>().default(() => new FileArtifactIndex()),
  waiter: z.custom<AnswerWaiter>().default(() => new PollingAnswerWaiter()),
});
export type AskCommandProps = z.input<typeof AskCommandPropsSchema>;

const emptyArtifacts: string[] = [];

const harnessByHost: Record<NativeHost, string> = { claude: "claude-code", codex: "codex" };

const exitCodeByOutcome = { answered: 0, withdrawn: 4, cancelled: 4, refused: 5 } as const;

/**
 * `ask` sends a question to the session mailbox when a session and a fresh
 * reader lease exist and prints its id at once; otherwise it names the
 * fallback route. `ask --wait` collects the outcome and `ask --withdraw`
 * gives the question up. Exit codes match `dash-hooks await`.
 */
export function createAskCommand(props: AskCommandProps): Command {
  const parsedProps = AskCommandPropsSchema.parse(props);
  const { getHost, home, hostSession, route, sender, waiter, artifactIndex } = parsedProps;
  const env = { ...parsedProps.env };

  return new Command("ask")
    .description("send a question to the session mailbox, or name the route to use when no one reads it")
    .option("--file <path>", "JSON file holding the question payload")
    .option("--session <id>", "host session id; defaults to the host's environment")
    .option("--artifact <id>", "attach an artifact shown in this session to the question; repeatable", (value: string, previous: string[]) => [...previous, value], emptyArtifacts)
    .option("--wait <id>", "wait for the outcome of a question and print it")
    .option("--withdraw <id>", "give a question up")
    .option("--timeout <seconds>", "how long --wait waits (default 3600)")
    .exitOverride()
    .action(async (raw: unknown) => {
      const parsed = AskOptionsSchema.safeParse(raw);
      if (!parsed.success) throw new AskUsageError(parsed.error.issues.map((issue) => issue.message).join("; "));
      const options = parsed.data;
      const modes = [options.file, options.wait, options.withdraw].filter((value) => value !== undefined);
      if (modes.length !== 1) throw new AskUsageError("Use exactly one of --file, --wait or --withdraw");

      const session = hostSession.resolve({ flag: options.session, env });
      const sessionId = session?.sessionId;
      const root = SessionMailbox.root(env, home);

      if (options.wait !== undefined || options.withdraw !== undefined) {
        if (sessionId === undefined) throw new AskUsageError("No host session id: pass --session");
        if (options.withdraw !== undefined) {
          sender.withdraw({ root, sessionId, questionId: options.withdraw });
          process.stdout.write(JSON.stringify({ id: options.withdraw, outcome: "withdrawn", reason: "agent" }) + "\n");
          return;
        }
        const questionId = options.wait ?? "";
        const result = await waiter.wait({ root, sessionId, questionId, ...(options.timeout !== undefined ? { timeoutSeconds: options.timeout } : {}) });
        if (result.status === "timeout") {
          process.stdout.write(JSON.stringify({ id: questionId, outcome: "timeout" }) + "\n");
          throw new ExitCodeError({ exitCode: 2 });
        }
        if (result.status === "failed") throw new ExitCodeError({ exitCode: 1, message: result.message });
        const answer = result.answer.payload;
        process.stdout.write(
          JSON.stringify({
            id: questionId,
            outcome: answer.outcome,
            ...(answer.reason !== undefined ? { reason: answer.reason } : {}),
            ...(answer.issues !== undefined ? { issues: answer.issues } : {}),
            answeredIn: answer.answeredIn,
            answers: answer.answers,
          }) + "\n",
        );
        const code = exitCodeByOutcome[answer.outcome];
        if (code !== 0) throw new ExitCodeError({ exitCode: code });
        return;
      }

      const question = AskCommandFile.read(options.file ?? "");
      const decision = route.decide({ sessionId, root, now: new Date() });
      if (decision.route === "host") {
        const fallback = question.terminalOnly ? "terminal" : "host";
        process.stdout.write(JSON.stringify({ route: fallback, reason: decision.reason }) + "\n");
        return;
      }
      const attached = [...new Set([...(question.artifacts ?? []).map((artifact) => artifact.artifactId), ...options.artifact])];
      for (const artifactId of attached) {
        if (artifactIndex.find({ root, sessionId: sessionId ?? "", artifactId }) === undefined) {
          throw new AskUsageError(`Unknown artifact ${artifactId}: it was not shown in this session; publish it with flight-rules show first`);
        }
      }
      const id = sender.send({
        root,
        sessionId: sessionId ?? "",
        harness: harnessByHost[getHost({ sessionHost: session?.host })],
        question: attached.length > 0 ? { ...question, artifacts: attached.map((artifactId) => ({ artifactId })) } : question,
      });
      process.stdout.write(JSON.stringify({ route: "mailbox", id }) + "\n");
    });
}

class AskCommandFile {
  static read(path: string): z.infer<typeof QuestionFileSchema> {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(path, "utf-8"));
    } catch (error) {
      throw new AskUsageError(`Cannot read question file ${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const parsed = QuestionFileSchema.safeParse(json);
    if (!parsed.success) throw new AskUsageError(`Invalid question file ${path}: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`);
    return parsed.data;
  }
}
