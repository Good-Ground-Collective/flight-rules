import { realpathSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { ShellCommandParser } from "../../shared/shell-git-argv/shell-command-parser.js";
import { GitArgv } from "../../shared/shell-git-argv/git-argv.js";
import type { ShellSegment } from "../../shared/shell-git-argv/shell-segment.js";
import { PreToolUseInputSchema, type PreToolUseDecision } from "../commit-guard/commit-guard.js";
import { ForceGate } from "../force-gate/force-gate.js";
import type { MissionMarker } from "../mission-marker/mission-marker.schema.js";
import { MissionMarkerStore } from "../mission-marker/mission-marker-store.js";
import type { SubagentHarness } from "../subagent-status/subagent-status.js";
import { DotGitMainCheckoutDetector } from "./dot-git-main-checkout-detector.js";
import type { MainCheckoutDetector } from "./main-checkout-detector.js";

/** Reports whether a session is running a mission. */
export interface MissionSessionReader {
  read(harness: SubagentHarness, sessionId: string): MissionMarker | undefined;
}

const MainCheckoutGuardPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })),
  markers: z.custom<MissionSessionReader>((value) => typeof value === "object" && value !== null).optional(),
  detector: z.custom<MainCheckoutDetector>((value) => typeof value === "object" && value !== null).optional(),
});
export type MainCheckoutGuardProps = z.input<typeof MainCheckoutGuardPropsSchema>;

const assignmentToken = /^[A-Za-z_][A-Za-z0-9_]*=/;
const commandPrefixes = new Set(["env", "command", "exec", "nohup", "builtin", "time", "nice", "sudo"]);
const prefixValueOptions: Record<string, ReadonlySet<string>> = {
  env: new Set(["-u", "-C", "-S"]),
  nice: new Set(["-n"]),
  time: new Set(["-f", "-o"]),
  sudo: new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T", "-U"]),
};
const noValueOptions: ReadonlySet<string> = new Set();
const mutatingSubcommands = new Set(["checkout", "switch", "commit", "merge", "rebase", "reset", "pull", "push", "stash", "cherry-pick", "restore", "revert", "am"]);
const mutatingFlightRulesVerbs = new Set(["commit", "checkout", "merge", "push", "raw"]);
const readOnlyStashActions = new Set(["list", "show"]);
const branchRewriteFlag = /^(--(move|delete)|-[A-Za-z]*[mMdD][A-Za-z]*)$/;

/**
 * Keeps a ticket subagent out of the main checkout while a mission runs.
 * Once ticket work happens in linked worktrees, a mutating git command run
 * in the main checkout would move HEAD under every other ticket, so a
 * subagent's `git checkout`, `commit`, `merge` and the like, or the
 * matching `flight-rules git` verb, is denied there and pointed at the
 * ticket's worktree. The orchestrating session, sessions with no mission,
 * and read-only git are never restricted. Directory tracking follows `cd`,
 * `pushd` and `git -C`; anything it cannot resolve is allowed. It is a
 * guardrail, not a security boundary.
 */
export class MainCheckoutGuard {
  private readonly env: Record<string, string | undefined>;
  private readonly markers: MissionSessionReader;
  private readonly detector: MainCheckoutDetector;
  private readonly forceGate: ForceGate;

  constructor(props: MainCheckoutGuardProps = {}) {
    const parsed = MainCheckoutGuardPropsSchema.parse(props);
    this.env = parsed.env;
    this.markers = parsed.markers ?? new MissionMarkerStore({ env: parsed.env });
    this.detector = parsed.detector ?? new DotGitMainCheckoutDetector();
    this.forceGate = new ForceGate({ env: parsed.env });
  }

  decide(payload: unknown): PreToolUseDecision | undefined {
    try {
      return this.evaluate(payload);
    } catch {
      return undefined;
    }
  }

  private evaluate(payload: unknown): PreToolUseDecision | undefined {
    const parsed = PreToolUseInputSchema.safeParse(payload);
    if (!parsed.success || parsed.data.tool_name !== "Bash") return undefined;
    const { agent_id: agentId, session_id: sessionId, cwd } = parsed.data;
    const command = parsed.data.tool_input?.command;
    if (agentId === undefined || sessionId === undefined || command === undefined) return undefined;
    const marker = this.markers.read("claude-code", sessionId);
    if (marker === undefined) return undefined;

    let dir = cwd;
    for (const segment of ShellCommandParser.parse(command, this.env)) {
      const tokens = this.withoutPrefixes(segment);
      const moved = this.moveDirectory(tokens, dir);
      if (moved !== undefined) {
        dir = moved.dir;
        continue;
      }

      const blocked = this.blockedCommand(segment, tokens, dir);
      if (blocked === undefined) continue;
      const root = this.detector.mainCheckoutOf(blocked.dir);
      if (root !== undefined && marker.repositoryRoot !== undefined && this.sameDirectory(root, marker.repositoryRoot)) return this.deny(blocked.label, root);
    }
    return undefined;
  }

  private sameDirectory(left: string, right: string): boolean {
    return this.realPath(left) === this.realPath(right);
  }

  private realPath(path: string): string {
    try {
      return realpathSync(path);
    } catch {
      return resolve(path);
    }
  }

  private withoutPrefixes(segment: ShellSegment): ShellSegment {
    let start = 0;
    while (start < segment.tokens.length) {
      const token = segment.tokens[start] ?? "";
      const base = token.slice(token.lastIndexOf("/") + 1);
      if (assignmentToken.test(token)) {
        start++;
      } else if (commandPrefixes.has(base)) {
        start = this.skipPrefixOptions(segment.tokens, start + 1, prefixValueOptions[base] ?? noValueOptions);
      } else {
        break;
      }
    }
    return { tokens: segment.tokens.slice(start), unresolved: segment.unresolved.slice(start) };
  }

  private skipPrefixOptions(tokens: string[], from: number, valueOptions: ReadonlySet<string>): number {
    let index = from;
    while (index < tokens.length) {
      const token = tokens[index] ?? "";
      if (token === "--") return index + 1;
      if (valueOptions.has(token)) index += 2;
      else if (token.startsWith("-") || assignmentToken.test(token)) index++;
      else break;
    }
    return index;
  }

  private moveDirectory(segment: ShellSegment, dir: string | undefined): { dir: string | undefined } | undefined {
    const [program, target] = segment.tokens;
    if (program !== "cd" && program !== "pushd") return undefined;
    if (target === undefined || segment.unresolved[1] === true || target === "-" || target.startsWith("~")) return { dir: undefined };
    if (isAbsolute(target)) return { dir: target };
    return { dir: dir === undefined ? undefined : resolve(dir, target) };
  }

  private blockedCommand(original: ShellSegment, segment: ShellSegment, dir: string | undefined): { label: string; dir: string } | undefined {
    const git = GitArgv.from(segment, dir);
    if (git !== undefined) {
      if (git.dir === undefined || !this.mutates(git.subcommand, git.args)) return undefined;
      return { label: `git ${git.subcommand ?? ""}`.trim(), dir: git.dir };
    }

    const verb = this.forceGate.verbsOf(original.tokens).find((candidate) => mutatingFlightRulesVerbs.has(candidate.name));
    if (verb === undefined || dir === undefined) return undefined;
    return { label: `flight-rules git ${verb.name}`, dir };
  }

  private mutates(subcommand: string | undefined, args: string[]): boolean {
    if (subcommand === undefined) return false;
    if (subcommand === "stash") return !readOnlyStashActions.has(args[0] ?? "");
    if (subcommand === "branch") return args.some((arg) => branchRewriteFlag.test(arg));
    return mutatingSubcommands.has(subcommand);
  }

  private deny(label: string, root: string): PreToolUseDecision {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: [
          `Blocked \`${label}\`: it would run in the main checkout (${root}) while a mission is running, which moves HEAD under every other ticket.`,
          "Run it inside the ticket's worktree instead; `flight-rules worktree list` shows where each ticket's worktree is.",
          "Read-only git (status, log, diff, show, fetch, rev-parse, worktree list) is still allowed here.",
        ].join("\n"),
      },
    };
  }
}
