import { Argument, Command } from "commander";
import { MissionIdSchema, MissionScopeSchema } from "../../../hooks/mission-marker/mission-marker.schema.js";

export class InvalidMissionIdError extends Error {
  override name = "InvalidMissionIdError";
}

/**
 * `mission start` and `mission stop` only acknowledge. The session's
 * mission-marker hook sees the command in the shell payload and records or
 * clears the marker, so a skill never handles a session id.
 */
export function createMissionCommand(): Command {
  const mission = new Command("mission").description("mark the start and end of a mission for this session");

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
