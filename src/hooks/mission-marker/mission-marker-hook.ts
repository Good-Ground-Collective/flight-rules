import { isAbsolute } from "node:path";
import { z } from "zod";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { MissionCommandDetector, type MissionCommand } from "./mission-command-detector.js";
import { MissionMarkerStore } from "./mission-marker-store.js";
import { GitRepositoryRootFinder } from "./repository-root-finder.js";
import { MissionRunStore } from "../../tasks/mission-run/mission-run-store.js";
import { RepositoryLeaseStore } from "../../git/repository-lease/repository-lease-store.js";
import { SessionLeaseHolders } from "../../git/repository-lease/session-lease-holders.js";

const shellToolNames = new Set(["bash", "shell", "local_shell", "exec_command"]);

const commandText = z.union([
  z.string(),
  z.array(z.string()).transform((parts) => (parts.length >= 3 && /^-\w*c$/.test(parts[1] ?? "") ? (parts[2] ?? "") : parts.join(" "))),
]);

const PostToolUsePayloadSchema = z.looseObject({
  hook_event_name: z.string().optional(),
  session_id: z.string().min(1),
  agent_id: z.string().optional(),
  cwd: z.string().optional(),
  tool_name: z.string(),
  tool_input: z.looseObject({ command: commandText.optional(), cmd: commandText.optional() }),
  tool_response: z.unknown().optional(),
});

const FailedResponseSchema = z.looseObject({
  exit_code: z.number().optional(),
  exitCode: z.number().optional(),
  returncode: z.number().optional(),
  is_error: z.boolean().optional(),
  isError: z.boolean().optional(),
  success: z.boolean().optional(),
  error: z.unknown().optional(),
});

const exitCodeInText = /exit(?:ed with)? code:?\s*(-?\d+)/i;

const MissionMarkerHookPropsSchema = z.object({
  store: z.instanceof(MissionMarkerStore).default(() => new MissionMarkerStore()),
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
  runs: z.instanceof(MissionRunStore).default(() => new MissionRunStore()),
  leases: z.instanceof(RepositoryLeaseStore).default(() => new RepositoryLeaseStore()),
  holders: z.instanceof(SessionLeaseHolders).default(() => new SessionLeaseHolders()),
});
export type MissionMarkerHookProps = z.input<typeof MissionMarkerHookPropsSchema>;

/**
 * PostToolUse handler that arms and disarms a session's mission marker; on
 * stop it also removes the run stored for the marker's checkout and scope and
 * releases the scope lease the session holds. A
 * stop that names another scope, or runs in another checkout, leaves the
 * session's marker and run alone. It
 * acts only on a successful `flight-rules mission start` or `mission stop`
 * run by the session itself; a sub-agent, any other command, a failed one or
 * a malformed payload changes nothing. It never throws.
 */
export class MissionMarkerHook {
  private readonly store: MissionMarkerStore;
  private readonly repositoryRoots: GitRepositoryRootFinder;
  private readonly runs: MissionRunStore;
  private readonly leases: RepositoryLeaseStore;
  private readonly holders: SessionLeaseHolders;
  private readonly detector = new MissionCommandDetector();

  constructor(props: MissionMarkerHookProps = {}) {
    const parsed = MissionMarkerHookPropsSchema.parse(props);
    this.store = parsed.store;
    this.repositoryRoots = parsed.repositoryRoots;
    this.runs = parsed.runs;
    this.leases = parsed.leases;
    this.holders = parsed.holders;
  }

  handle(harness: SubagentHarness, payload: unknown): void {
    try {
      this.apply(harness, payload);
    } catch {
      return;
    }
  }

  private apply(harness: SubagentHarness, payload: unknown): void {
    const parsed = PostToolUsePayloadSchema.safeParse(payload);
    if (!parsed.success) return;

    const input = parsed.data;
    if (input.agent_id !== undefined) return;
    if (input.hook_event_name !== undefined && input.hook_event_name !== "PostToolUse") return;
    if (!shellToolNames.has(input.tool_name.toLowerCase())) return;
    if (this.failed(input.tool_response)) return;

    const line = input.tool_input.command ?? input.tool_input.cmd;
    const commands = line === undefined ? [] : this.detector.detect(line);
    for (const command of commands) this.applyCommand(harness, input.session_id, input.cwd, command);
  }

  private applyCommand(harness: SubagentHarness, sessionId: string, cwd: string | undefined, command: MissionCommand): void {
    const repositoryRoot = cwd === undefined || !isAbsolute(cwd) ? undefined : this.repositoryRoots.findMain(cwd);

    if (command.kind === "stop") {
      const marker = this.store.read(harness, sessionId);
      if (marker === undefined) return;
      const target = command.target;
      const otherMission = target !== undefined && (target.scope !== marker.scope || target.id !== marker.id || repositoryRoot !== marker.repositoryRoot);
      if (otherMission) return;
      this.runs.remove({ repositoryRoot: marker.repositoryRoot, scope: marker.scope, id: marker.id });
      this.store.remove(harness, sessionId);
      this.leases.release(marker.repositoryRoot, { kind: "scope", scope: marker.scope, id: marker.id }, this.holders.forSession(harness, sessionId));
      return;
    }

    if (repositoryRoot === undefined) return;

    this.store.write({
      v: 1,
      harness,
      sessionId,
      scope: command.scope,
      id: command.id,
      repositoryRoot,
      startedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });
  }

  private failed(response: unknown): boolean {
    if (typeof response === "string") return this.failedText(response);

    const parsed = FailedResponseSchema.safeParse(response);
    if (!parsed.success) return false;

    const body = parsed.data;
    const code = body.exit_code ?? body.exitCode ?? body.returncode;
    if (code !== undefined && code !== 0) return true;
    if (body.is_error === true || body.isError === true || body.success === false) return true;
    return body.error !== undefined && body.error !== null && body.error !== false && body.error !== "";
  }

  private failedText(text: string): boolean {
    const code = exitCodeInText.exec(text)?.[1];
    if (code !== undefined) return Number(code) !== 0;
    try {
      return this.failed(JSON.parse(text));
    } catch {
      return false;
    }
  }
}
