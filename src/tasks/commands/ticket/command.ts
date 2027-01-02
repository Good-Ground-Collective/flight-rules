import { Command, Option } from "commander";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";
import { resolveBody } from "../resolve-body.js";
import { collect } from "../../../shared/collect.js";
import { SandboxSchema } from "../../task-tracker/sandbox.schema.js";
import { z } from "zod";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import { DefaultTrackerEntityOperations } from "../../../operations/tracker-entity-operations.js";
import {
  LaunchOperationAccessPolicy,
  OperationCliError,
  type OperationRegistry,
} from "../../../operations/operation-registry.js";

type CreateTicketOptions = {
  title: string;
  body?: string;
  bodyFile?: string;
  epicId?: string;
  labels?: string;
  assignee?: string;
  kind?: "bug" | "story";
  repository?: string;
  reporter?: string;
  sandbox?: string;
  allowLocalPaths?: boolean;
  skipBodyValidation?: boolean;
};

type EditTicketOptions = {
  repository?: string;
  sandbox?: string;
  body?: string;
  bodyFile?: string;
  title?: string;
  labels?: string;
  attach: string[];
  allowLocalPaths?: boolean;
  skipBodyValidation?: boolean;
};

export function createTicketCommand(
  getTracker: () => TaskTracker,
  registry?: OperationRegistry,
): Command {
  const ticket = new Command("ticket");
  const operations = new RegistryCommandOperationClient({
    registry:
      registry ??
      new DefaultTrackerEntityOperations({ getTracker, cwd: process.cwd() }).registry(
        new LaunchOperationAccessPolicy({
          allowedEffects: ["read", "write", "network", "process"],
        }),
      ),
  });

  ticket
    .command("create")
    .exitOverride()
    .requiredOption("--title <title>", "ticket title")
    .option("--body <body>", "ticket body (or use --body-file)")
    .option("--body-file <path>", "read the ticket body from a file")
    .option("--epic-id <id>", "parent epic id; omit to create a standalone ticket")
    .option("--labels <labels>", "comma-separated labels")
    .option("--assignee <user>", "assignee login")
    .addOption(
      new Option(
        "--kind <kind>",
        "ticket kind: bug creates a Bug-typed ticket validated as a bug report (see docs/bug-report-format.md); story is the layered-body default",
      ).choices(["bug", "story"]),
    )
    .option("--repository <owner/repo>", "repository the ticket's work belongs in")
    .addOption(
      new Option(
        "--sandbox <mode>",
        "where the work must run: host for iOS or macOS work; container when unset (see docs/layered-body-format.md)",
      ).choices(SandboxSchema.options),
    )
    .option("--reporter <accountId>", "account id of the person who asked, set as the Jira reporter")
    .option(
      "--allow-local-paths",
      "accept machine-local paths in the body (see docs/layered-body-format.md)",
    )
    .option(
      "--skip-body-validation",
      "skip the body format check, for a body that is deliberately off-format (see docs/layered-body-format.md)",
    )
    .action(async (opts: CreateTicketOptions) => {
      const body = resolveBody({ body: opts.body, bodyFile: opts.bodyFile });
      const result = await operations.invoke(
        "ticket-create",
        {
          title: opts.title,
          body,
          labels: opts.labels !== undefined ? opts.labels.split(",") : [],
          ...(opts.epicId !== undefined ? { epicId: opts.epicId } : {}),
          ...(opts.assignee !== undefined ? { assignee: opts.assignee } : {}),
          ...(opts.kind !== undefined ? { kind: opts.kind } : {}),
          ...(opts.repository !== undefined ? { repository: opts.repository } : {}),
          ...(opts.reporter !== undefined ? { reporter: opts.reporter } : {}),
          ...(opts.sandbox !== undefined ? { sandbox: opts.sandbox } : {}),
          allowLocalPaths: opts.allowLocalPaths ?? false,
          skipBodyValidation: opts.skipBodyValidation ?? false,
        },
        z.unknown(),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  ticket
    .command("edit")
    .exitOverride()
    .argument("<id>", "ticket id")
    .option("--body <body>", "new ticket body (or use --body-file)")
    .option("--body-file <path>", "read the new ticket body from a file")
    .option("--title <title>", "new ticket title (unchanged if omitted)")
    .option("--labels <labels>", "comma-separated labels replacing existing free-form labels")
    .option("--repository <owner/repo>", "set the repository the ticket's work belongs in")
    .addOption(
      new Option(
        "--sandbox <mode>",
        "where the work must run: host for iOS or macOS work; container when unset (see docs/layered-body-format.md)",
      ).choices(SandboxSchema.options),
    )
    .option("--attach <spec>", "file to attach, as <path>#<caption> (repeatable)", collect, [])
    .option(
      "--allow-local-paths",
      "accept machine-local paths in the body (see docs/layered-body-format.md)",
    )
    .option(
      "--skip-body-validation",
      "skip the body format check, for a body that is deliberately off-format (see docs/layered-body-format.md)",
    )
    .action(async (id: string, opts: EditTicketOptions) => {
      const hasBody = opts.body !== undefined || opts.bodyFile !== undefined;
      if (!hasBody && opts.repository === undefined && opts.sandbox === undefined) {
        throw new Error("one of --body, --body-file, --repository or --sandbox is required");
      }
      const result = await operations.invoke(
        "ticket-edit",
        {
          id,
          ...(hasBody ? { body: resolveBody({ body: opts.body, bodyFile: opts.bodyFile }) } : {}),
          ...(opts.repository !== undefined ? { repository: opts.repository } : {}),
          ...(opts.sandbox !== undefined ? { sandbox: opts.sandbox } : {}),
          ...(opts.title !== undefined ? { title: opts.title } : {}),
          ...(opts.labels !== undefined ? { labels: opts.labels.split(",") } : {}),
          attach: opts.attach,
          allowLocalPaths: opts.allowLocalPaths ?? false,
          skipBodyValidation: opts.skipBodyValidation ?? false,
        },
        z.unknown(),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  ticket
    .command("get")
    .exitOverride()
    .argument("<id>", "ticket id")
    .option("--section <name>", "extract a single body section (e.g. acceptance-criteria)")
    .action(async (id: string, opts: { section?: string }) => {
      const result = await operations.invoke(
        "ticket-get",
        { id, ...(opts.section === undefined ? {} : { section: opts.section }) },
        z.unknown(),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  ticket
    .command("block")
    .exitOverride()
    .argument("<id>", "ticket id to block")
    .requiredOption("--by <blockerId>", "id of the ticket that must close first")
    .option(
      "--cross-epic-reason <why>",
      "one-line justification, required when the two tickets sit in different epics (see docs/epic-boundaries.md)",
    )
    .action(async (id: string, opts: { by: string; crossEpicReason?: string }) => {
      const outcome = await operations.invoke(
        "ticket-block",
        {
          ticketId: id,
          blockerId: opts.by,
          ...(opts.crossEpicReason === undefined ? {} : { reason: opts.crossEpicReason }),
        },
        z.object({ warnings: z.array(z.string()) }).passthrough(),
      );
      for (const warning of outcome.warnings) process.stderr.write(`warning: ${warning}\n`);
    });

  ticket
    .command("unblock")
    .exitOverride()
    .argument("<id>", "ticket id to unblock")
    .requiredOption("--by <blockerId>", "id of the blocking ticket to remove")
    .action(async (id: string, opts: { by: string }) => {
      await operations.invoke("ticket-unblock", { ticketId: id, blockerId: opts.by }, z.unknown());
    });

  ticket
    .command("status")
    .exitOverride()
    .argument("<id>", "ticket id to transition")
    .requiredOption("--to <status>", 'target status, e.g. "In Progress" or "In Review"')
    .action(async (id: string, opts: { to: string }) => {
      const result = await operations.invoke("ticket-status", { id, status: opts.to }, z.unknown());
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  ticket
    .command("advance")
    .exitOverride()
    .argument("<id>", "ticket id to move forward")
    .addOption(
      new Option("--event <event>", "lifecycle event that happened")
        .choices(["started", "pr-opened", "merged"])
        .makeOptionMandatory(),
    )
    .action(async (id: string, opts: { event: string }) => {
      try {
        const result = await operations.invoke("ticket-advance", { id, event: opts.event }, z.unknown());
        process.stdout.write(JSON.stringify(result) + "\n");
      } catch (error) {
        if (error instanceof OperationCliError && error.partialData !== undefined) {
          process.stdout.write(JSON.stringify(error.partialData) + "\n");
        }
        throw error;
      }
    });

  ticket
    .command("transitions")
    .exitOverride()
    .argument("<id>", "ticket id")
    .action(async (id: string) => {
      const result = await operations.invoke("ticket-transitions", { id }, z.unknown());
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  ticket
    .command("comment")
    .exitOverride()
    .argument("<id>", "ticket id")
    .option("--body <body>", "comment body (or use --body-file)")
    .option("--body-file <path>", "read the comment body from a file")
    .option("--attach <spec>", "file to attach, as <path>#<caption> (repeatable)", collect, [])
    .action(async (id: string, opts: { body?: string; bodyFile?: string; attach: string[] }) => {
      const raw = resolveBody({ body: opts.body, bodyFile: opts.bodyFile });
      const comment = await operations.invoke(
        "ticket-comment",
        { id, body: raw, attach: opts.attach },
        z.unknown(),
      );
      process.stdout.write(JSON.stringify(comment) + "\n");
    });

  ticket
    .command("label")
    .exitOverride()
    .argument("<id>", "ticket id")
    .option("--add <label>", "label to add (repeatable)", collect, [])
    .option("--remove <label>", "label to remove (repeatable)", collect, [])
    .action(async (id: string, opts: { add: string[]; remove: string[] }) => {
      const result = await operations.invoke(
        "ticket-label",
        { id, add: opts.add, remove: opts.remove },
        z.unknown(),
      );
      process.stdout.write(JSON.stringify(result) + "\n");
    });

  return ticket;
}
