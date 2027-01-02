import { text } from "node:stream/consumers";
import { Command } from "commander";
import { z } from "zod";
import { createFlightRules } from "../../../flight-rules/flight-rules.js";
import type { NativeHost } from "../../../plugins/native-installation/native-installation.js";
import type { PluginVersionCheck } from "../../../plugins/plugin-version/plugin-version-check.js";
import { PreBashHook } from "../../pre-bash/pre-bash.js";
import { MissionMarkerHook } from "../../mission-marker/mission-marker-hook.js";
import { MissionStopHook } from "../../mission-stop/mission-stop-hook.js";
import { OperationMissionStatusReader } from "../../mission-stop/operation-mission-status-reader.js";
import { SubagentHarnessSchema, SubagentStatusRecorder } from "../../subagent-status/subagent-status.js";
import { SessionPresenceStore } from "../../session-presence/session-presence-store.js";
import { MissionLeaseHeartbeat } from "../../mission-lease/mission-lease-heartbeat.js";

const SessionStartPayloadSchema = z.looseObject({ cwd: z.string().min(1) });

const DeadlineMsSchema = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().positive());

export function createHookCommand(
  getHandler: () => PreBashHook = () => new PreBashHook(),
  readStdin: () => Promise<string> = () => text(process.stdin),
  getStatusRecorder: () => SubagentStatusRecorder = () => new SubagentStatusRecorder(),
  getMarkerHook: () => MissionMarkerHook = () => new MissionMarkerHook(),
  getStopHook: (deadlineMs: number) => MissionStopHook = (deadlineMs) => {
    const reader = new OperationMissionStatusReader();
    return new MissionStopHook({ status: (scope, id, cwd) => reader.read(scope, id, cwd), deadlineMs });
  },
  endProcess: (exitCode: number) => void = (exitCode) => process.exit(exitCode),
  getHeartbeat: () => MissionLeaseHeartbeat = () => new MissionLeaseHeartbeat(),
  getPresence: () => SessionPresenceStore = () => new SessionPresenceStore(),
  getVersionCheck: (host: NativeHost, cwd: string) => PluginVersionCheck = (host, cwd) =>
    createFlightRules({ host, cwd }).pluginVersionCheck(),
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
      "SubagentStart, SubagentStop, StopFailure, PostToolUse and SessionEnd: keep a status file per sub-agent under $XDG_STATE_HOME/flight-rules/agents for terminal multiplexers, renew the session's mission lease on tool calls, and record the directory each session works in under $XDG_STATE_HOME/flight-rules/sessions so a worktree sweep spares it; Claude Code and Codex; local only, no output, never blocks",
    )
    .option("--harness <harness>", "the host running the hook: claude-code or codex", "claude-code")
    .exitOverride()
    .action(async (opts: { harness: string }) => {
      try {
        const harness = SubagentHarnessSchema.safeParse(opts.harness);
        if (!harness.success) return;
        const payload: unknown = JSON.parse(await readStdin());
        getStatusRecorder().handle(harness.data, payload);
        getHeartbeat().handle(harness.data, payload);
        getPresence().handle(harness.data, payload);
      } catch {
        // A status file is never worth slowing or breaking the agent.
        return;
      }
    });

  hook
    .command("mission-marker")
    .description(
      "PostToolUse(shell): record which session started a mission, from `flight-rules mission start` and `mission stop`, under the flight-rules home (~/.flight-rules/missions/markers, or $FLIGHT_RULES_HOME); Claude Code and Codex; local only, no output, never blocks",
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
      "Stop: keep a session that started a mission going while mission status has work an agent can move; Claude Code and Codex; does nothing in sessions without a mission marker, allows the stop on any error; ends the process once it has answered, even if a status call is still in flight",
    )
    .option("--harness <harness>", "the host running the hook: claude-code or codex", "claude-code")
    .option("--deadline-ms <ms>", "how long mission status may take before the stop is allowed, in milliseconds; an invalid value allows the stop", "20000")
    .exitOverride()
    .action(async (opts: { harness: string; deadlineMs: string }) => {
      let answer: string | undefined;
      try {
        const harness = SubagentHarnessSchema.safeParse(opts.harness);
        const deadlineMs = DeadlineMsSchema.safeParse(opts.deadlineMs);
        if (harness.success && deadlineMs.success) {
          const output = await getStopHook(deadlineMs.data).handle(harness.data, JSON.parse(await readStdin()));
          if (output !== undefined) answer = JSON.stringify(output) + "\n";
        }
      } catch {
        answer = undefined;
      }
      if (answer === undefined) {
        endProcess(0);
        return;
      }
      process.stdout.write(answer, () => endProcess(0));
    });

  hook
    .command("plugin-version")
    .description(
      "SessionStart: show one line when the flight-rules command on PATH and the installed plugin are different versions; Claude Code and Codex; local only, prints nothing otherwise, never blocks",
    )
    .option("--harness <harness>", "the host running the hook: claude-code or codex", "claude-code")
    .exitOverride()
    .action(async (opts: { harness: string }) => {
      try {
        const harness = SubagentHarnessSchema.safeParse(opts.harness);
        if (!harness.success) return;
        const { cwd } = SessionStartPayloadSchema.parse(JSON.parse(await readStdin()));
        const host = harness.data === "codex" ? "codex" : "claude";
        const mismatch = await getVersionCheck(host, cwd).mismatch();
        if (mismatch === undefined) return;
        const systemMessage = `flight-rules versions differ: ${mismatch.detail}. ${mismatch.remedy}`;
        process.stdout.write(JSON.stringify({ systemMessage }) + "\n");
      } catch {
        // A version warning is never worth breaking the start of a session.
        return;
      }
    });

  return hook;
}
