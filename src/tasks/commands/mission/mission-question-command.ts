import { Argument, Option, type Command } from "commander";
import { z } from "zod";
import { MissionScopeSchema, type MissionScope } from "../../../hooks/mission-marker/mission-marker.schema.js";
import type { HostSession } from "../../../session-mailbox/host-session/host-session.js";
import { MissionQuestionError } from "../../mission-question/mission-question-error.js";
import { MissionQuestionStore } from "../../mission-question/mission-question-store.js";
import { MissionQuestionSchema, missionQuestionAsksLength, type MissionQuestion } from "../../mission-question/mission-question.schema.js";
import type { MissionRunKey } from "../../mission-run/mission-run.schema.js";

const MissionQuestionCommandPropsSchema = z.object({
  questions: z.instanceof(MissionQuestionStore),
  session: z.custom<HostSession>((value) => typeof value === "object" && value !== null),
  env: z.custom<Record<string, string | undefined>>((value) => typeof value === "object" && value !== null),
  runKey: z.custom<(scope: MissionScope, id: string) => MissionRunKey>((value) => typeof value === "function"),
  missionId: z.custom<(id: string) => string>((value) => typeof value === "function"),
  timestamp: z.custom<() => string>((value) => typeof value === "function"),
});
export type MissionQuestionCommandProps = z.input<typeof MissionQuestionCommandPropsSchema>;

/**
 * The `mission question add|list|close` commands: they record, list and close
 * the questions put to a person while a mission runs, in a file of their own
 * that `mission start` and `mission stop` leave alone.
 */
export class MissionQuestionCommand {
  private readonly props: z.output<typeof MissionQuestionCommandPropsSchema>;

  constructor(props: MissionQuestionCommandProps) {
    this.props = MissionQuestionCommandPropsSchema.parse(props);
  }

  /** Adds the `question` group to the `mission` command. */
  attach(mission: Command): void {
    const { questions, session, env, runKey, missionId, timestamp } = this.props;
    const question = mission.command("question").description("record, list and close the questions this mission has put to a person, so a question that is still open is not asked twice");

    question
      .command("add")
      .description("record a question that was just asked; adding an id that is already recorded replaces its entry")
      .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
      .argument("<id>", "the epic or initiative id")
      .argument("<question-id>", "the id `ask_human` or `flight-rules ask` gave the question")
      .addOption(new Option("--route <route>", "how the question was asked").choices(MissionQuestionSchema.shape.route.options).makeOptionMandatory())
      .requiredOption("--asks <text>", `what was asked, at most ${missionQuestionAsksLength} characters`)
      .option("--ticket <ticket>", "the ticket the question is about; leave out for a question about the whole mission")
      .option("--session <id>", "host session that asked; defaults to the host's environment")
      .exitOverride()
      .action((scope: MissionScope, id: string, questionId: string, opts: { route: MissionQuestion["route"]; asks: string; ticket?: string; session?: string }) => {
        const key = runKey(scope, missionId(id));
        const asking = session.resolve({ flag: opts.session, env: { ...env } });
        const entry = MissionQuestionSchema.safeParse({
          questionId,
          route: opts.route,
          ticket: opts.ticket === undefined ? null : opts.ticket.trim(),
          asks: opts.asks.trim(),
          sessionId: asking?.sessionId ?? null,
          askedAt: timestamp(),
        });
        if (!entry.success) throw new MissionQuestionError(`invalid question: ${entry.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`);

        questions.add(key, entry.data);
        process.stdout.write(JSON.stringify({ question: "recorded", scope, id: key.id, entry: entry.data }) + "\n");
      });

    question
      .command("list")
      .description("print the open questions recorded for the mission, oldest first, as JSON")
      .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
      .argument("<id>", "the epic or initiative id")
      .exitOverride()
      .action((scope: MissionScope, id: string) => {
        const key = runKey(scope, missionId(id));
        process.stdout.write(JSON.stringify({ questions: questions.list(key), scope, id: key.id }) + "\n");
      });

    question
      .command("close")
      .description("remove a question that was answered or dropped; fails when the id is not recorded")
      .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
      .argument("<id>", "the epic or initiative id")
      .argument("<question-id>", "the id the question was recorded under")
      .exitOverride()
      .action((scope: MissionScope, id: string, questionId: string) => {
        const key = runKey(scope, missionId(id));
        const closed = questions.close(key, questionId);
        process.stdout.write(JSON.stringify({ question: "closed", scope, id: key.id, entry: closed }) + "\n");
      });
  }
}
