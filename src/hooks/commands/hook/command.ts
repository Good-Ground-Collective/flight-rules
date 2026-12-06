import { text } from "node:stream/consumers";
import { Command } from "commander";
import { PreBashHook } from "../../pre-bash/pre-bash.js";
import { MissionMarkerHook } from "../../mission-marker/mission-marker-hook.js";
import { MissionStopHook } from "../../mission-stop/mission-stop-hook.js";
import { OperationMissionStatusReader } from "../../mission-stop/operation-mission-status-reader.js";
import { SubagentHarnessSchema, SubagentStatusRecorder } from "../../subagent-status/subagent-status.js";

export function createHookCommand(
  getHandler: () => PreBashHook = () => new PreBashHook(),
  readStdin: () => Promise<string> = () => text(process.stdin),
  getStatusRecorder: () => SubagentStatusRecorder = () => new SubagentStatusRecorder(),
  getMarkerHook: () => MissionMarkerHook = () => new MissionMarkerHook(),
  getStopHook: () => MissionStopHook = () => {
    const reader = new OperationMissionStatusReader();
    return new MissionStopHook({ status: (scope, id, cwd) => reader.read(scope, id, cwd) });
  },
): Command {
  const hook = new Command("hook").description("handlers for the plugin's Claude Code hooks");

  hook
    .command("pre-bash")
    .alias("guard-commit")
    .description(
      "PreToolUse(Bash): block a hand-written `git commit` in a flight-rules repo, and strip Claude's attribution trailers from commit and PR commands",
    )
    .exitOverride()
    .action(async () => {
      try {
        const output = getHandler().handle(JSON.parse(await readStdin()));
        if (output !== undefined) process.stdout.write(JSON.stringify(output) + "\n");
      } catch {
        // A hook must never break the agent's shell, so any failure allows the command.
        return;
      }
    });

  hook
    .command("subagent-status")
    .description(
      "SubagentStart, SubagentStop, StopFailure, PostToolUse and SessionEnd: keep a status file per sub-agent under $XDG_STATE_HOME/flight-rules/agents for terminal multiplexers; Claude Code and Codex; local only, no output, never blocks",
    )
    .option("--harness <harness>", "the host running the hook: claude-code or codex", "claude-code")
    .exitOverride()
    .action(async (opts: { harness: string }) => {
      try {
        const harness = SubagentHarnessSchema.safeParse(opts.harness);
        if (!harness.success) return;
        getStatusRecorder().handle(harness.data, JSON.parse(await readStdin()));
      } catch {
        // A status file is never worth slowing or breaking the agent.
        return;
      }
    });

  hook
    .command("mission-marker")
    .description(
      "PostToolUse(shell): record which session started a mission, from `flight-rules mission start` and `mission stop`, under $XDG_STATE_HOME/flight-rules/missions; Claude Code and Codex; local only, no output, never blocks",
    )
    .option("--harness <harness>", "the host running the hook: claude-code or codex", "claude-code")
    .exitOverride()
    .action(async (opts: { harness: string }) => {
      try {
        const harness = SubagentHarnessSchema.safeParse(opts.harness);
        if (!harness.success) return;
        getMarkerHook().handle(harness.data, JSON.parse(await readStdin()));
      } catch {
        return;
      }
    });

  hook
    .command("mission-stop")
    .description(
      "Stop: keep a session that started a mission going while mission status has work an agent can move; Claude Code and Codex; does nothing in sessions without a mission marker, allows the stop on any error",
    )
    .option("--harness <harness>", "the host running the hook: claude-code or codex", "claude-code")
    .exitOverride()
    .action(async (opts: { harness: string }) => {
      try {
        const harness = SubagentHarnessSchema.safeParse(opts.harness);
        if (!harness.success) return;
        const output = await getStopHook().handle(harness.data, JSON.parse(await readStdin()));
        if (output !== undefined) process.stdout.write(JSON.stringify(output) + "\n");
      } catch {
        return;
      }
    });

  return hook;
}
