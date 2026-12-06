import { Argument, Command } from "commander";
import type { PullRequestHost } from "../../../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../../../shared/config.js";
import { MissionStatusSchema } from "../../mission-status/mission-status.schema.js";
import { RegistryCommandOperationClient } from "../../../operations/command-operation-client.js";
import { DefaultTrackerReadOperations } from "../../../operations/tracker-read-operations.js";
import type { OperationRegistry } from "../../../operations/operation-registry.js";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";
import { MissionIdSchema, MissionScopeSchema } from "../../../hooks/mission-marker/mission-marker.schema.js";

export class InvalidMissionIdError extends Error {
  override name = "InvalidMissionIdError";
}

export class MissionCycleError extends Error {
  override name = "MissionCycleError";
}

/**
 * `mission status` prints a mission's classified state as JSON.
 * `mission start` and `mission stop` only acknowledge. The session's
 * mission-marker hook sees the command in the shell payload and records or
 * clears the marker, so a skill never handles a session id.
 */
export function createMissionCommand(
  getTracker: () => TaskTracker,
  getPrHost: () => PullRequestHost,
  getConfig: () => Pick<Config, "inProgressStatus" | "inReviewStatus"> = () => ({}),
  registry?: OperationRegistry,
): Command {
  const mission = new Command("mission").description("read a mission's status and mark its start and end for this session");
  const operations = new RegistryCommandOperationClient({
    registry: registry ?? new DefaultTrackerReadOperations({ getTracker, getPrHost, getConfig }).registry(),
  });

  mission
    .command("status")
    .description("print the next action for every ticket of an epic or an initiative as JSON")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .exitOverride()
    .action(async (scope: string, id: string) => {
      const status = await operations.invoke("mission-status", { scope, id }, MissionStatusSchema);
      for (const warning of status.warnings) process.stderr.write(warning + "\n");
      process.stdout.write(JSON.stringify(status) + "\n");
      if (status.cycles.length > 0) {
        throw new MissionCycleError(`dependency cycle detected among tickets: ${status.cycles.map((cycle) => cycle.join(", ")).join("; ")}`);
      }
    });

  mission
    .command("start")
    .description("announce that this session is running a mission over an epic or an initiative")
    .addArgument(new Argument("<scope>", "epic or initiative").choices(MissionScopeSchema.options))
    .argument("<id>", "the epic or initiative id")
    .exitOverride()
    .action((scope: string, id: string) => {
      const parsed = MissionIdSchema.safeParse(id);
      if (!parsed.success) throw new InvalidMissionIdError(`Invalid mission id "${id}": use letters, digits, ".", "_" and "-"`);
      process.stdout.write(JSON.stringify({ mission: "started", scope, id: parsed.data }) + "\n");
    });

  mission
    .command("stop")
    .description("announce that this session's mission has ended")
    .exitOverride()
    .action(() => {
      process.stdout.write(JSON.stringify({ mission: "stopped" }) + "\n");
    });

  return mission;
}
