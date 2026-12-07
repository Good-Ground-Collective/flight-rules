import { resolve } from "node:path";
import { homedir } from "node:os";
import { agentArtifactWidths } from "@good-ground-collective/agentic-communication-standards";
import { SessionMailbox } from "@good-ground-collective/agentic-communication-standards/mailbox";
import { Command } from "commander";
import { z } from "zod";
import { ExtensionArtifactFileKinds, type ArtifactFileKinds } from "../../artifact-file-kinds/artifact-file-kinds.js";
import { MailboxArtifactPublisher, type ArtifactPublisher } from "../../artifact-publisher/artifact-publisher.js";
import { ShowUsageError } from "../../errors.js";
import { EnvHostSession, type HostSession } from "../../host-session/host-session.js";
import { LeaseMailboxRoute, type MailboxRoute } from "../../mailbox-route/mailbox-route.js";

const ShowOptionsSchema = z.object({
  file: z.string("--file is required").min(1),
  title: z.string().min(1).optional(),
  artifact: z.uuid("--artifact takes an artifact id").optional(),
  session: z.string().optional(),
  width: z.enum(agentArtifactWidths, "--width takes compact or wide").default("wide"),
});

const ShowCommandPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
  hostSession: z.custom<HostSession>().default(() => new EnvHostSession()),
  route: z.custom<MailboxRoute>().default(() => new LeaseMailboxRoute()),
  publisher: z.custom<ArtifactPublisher>().default(() => new MailboxArtifactPublisher()),
  kinds: z.custom<ArtifactFileKinds>().default(() => new ExtensionArtifactFileKinds()),
});
export type ShowCommandProps = z.input<typeof ShowCommandPropsSchema>;

/**
 * `show` publishes a file as an `agent.artifact` through the session mailbox
 * when a session and a fresh reader lease exist and prints the artifact id;
 * otherwise it writes nothing and returns the file's path so the skill can
 * present it itself.
 */
export function createShowCommand(props: ShowCommandProps = {}): Command {
  const parsedProps = ShowCommandPropsSchema.parse(props);
  const { home, hostSession, route, publisher, kinds } = parsedProps;
  const env = { ...parsedProps.env };

  return new Command("show")
    .description("publish a file as an artifact in the session mailbox, or name the file to present when no one reads it")
    .option("--file <path>", "markdown, HTML, Mermaid or image file to publish")
    .option("--title <title>", "the artifact's title; required for the first version")
    .option("--artifact <id>", "publish a new version of this artifact")
    .option("--session <id>", "host session id; defaults to the host's environment")
    .option("--width <width>", "compact or wide (default wide)")
    .exitOverride()
    .action((raw: unknown) => {
      const parsed = ShowOptionsSchema.safeParse(raw);
      if (!parsed.success) throw new ShowUsageError(parsed.error.issues.map((issue) => issue.message).join("; "));
      const options = parsed.data;
      kinds.of(options.file);
      if (options.artifact === undefined && options.title === undefined) throw new ShowUsageError("--title is required for the first version of an artifact");

      const sessionId = hostSession.resolve({ flag: options.session, env })?.sessionId;
      const root = SessionMailbox.root(env, home);
      const decision = route.decide({ sessionId, root, now: new Date() });
      if (decision.route === "host") {
        process.stdout.write(JSON.stringify({ route: "host", reason: decision.reason, path: resolve(options.file) }) + "\n");
        return;
      }
      const published = publisher.publish({
        root,
        sessionId: sessionId ?? "",
        path: options.file,
        width: options.width,
        ...(options.title !== undefined ? { title: options.title } : {}),
        ...(options.artifact !== undefined ? { artifactId: options.artifact } : {}),
      });
      process.stdout.write(JSON.stringify({ route: "mailbox", artifactId: published.artifactId, version: published.version }) + "\n");
    });
}
