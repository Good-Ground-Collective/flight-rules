import { z } from "zod";
import { GitDirForceGrantStore } from "../../git/force-grant/git-dir-force-grant-store.js";
import { ShellCommandParser } from "../../shared/shell-git-argv/shell-command-parser.js";
import type { ShellSegment } from "../../shared/shell-git-argv/shell-segment.js";
import { PreToolUseInputSchema } from "../commit-guard/commit-guard.js";

export interface ForceGateDecision {
  hookSpecificOutput: {
    hookEventName: "PreToolUse";
    permissionDecision: "deny" | "ask";
    permissionDecisionReason: string;
  };
}

const ForceGatePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => ({ ...process.env })),
});

const assignmentToken = /^[A-Za-z_][A-Za-z0-9_]*=/;
const flightRulesProgram = /(^|\/)flight-rules$/;

/**
 * Keeps history rewrites a human decision. An agent's `flight-rules git push
 * --force` or `flight-rules git commit --amend --force` asks the human for
 * approval through Claude Code's permission prompt, unless the human holds a
 * live force grant for the repo. Any agent attempt to run `force-grant` is
 * denied, because a grant only means something when the human made it.
 * Command parsing is best-effort: anything it cannot read passes untouched.
 */
export class ForceGate {
  private readonly env: Record<string, string | undefined>;

  constructor(props: z.input<typeof ForceGatePropsSchema> = {}) {
    this.env = ForceGatePropsSchema.parse(props).env;
  }

  decide(payload: unknown): ForceGateDecision | undefined {
    const parsed = PreToolUseInputSchema.safeParse(payload);
    if (!parsed.success || parsed.data.tool_name !== "Bash") return undefined;
    const command = parsed.data.tool_input?.command;
    if (command === undefined) return undefined;

    let segments: ShellSegment[];
    try {
      segments = ShellCommandParser.parse(command, this.env);
    } catch {
      return undefined;
    }
    const verbs = segments.map((segment) => this.flightRulesGitVerb(segment));

    if (verbs.some((verb) => verb?.name === "force-grant")) return this.denyGrant();
    if (!verbs.some((verb) => verb !== undefined && this.forces(verb))) return undefined;

    const dir = this.env["CLAUDE_PROJECT_DIR"] ?? parsed.data.cwd;
    if (dir !== undefined && this.hasLiveGrant(dir)) return undefined;
    return this.askForForce();
  }

  private flightRulesGitVerb(segment: ShellSegment): { name: string; args: string[] } | undefined {
    const tokens = [...segment.tokens];
    while (tokens[0] !== undefined && assignmentToken.test(tokens[0])) tokens.shift();
    const [program, git, name, ...args] = tokens;
    if (program === undefined || !flightRulesProgram.test(program) || git !== "git" || name === undefined) return undefined;
    return { name, args };
  }

  private forces(verb: { name: string; args: string[] }): boolean {
    if (!verb.args.includes("--force")) return false;
    return verb.name === "push" || (verb.name === "commit" && verb.args.includes("--amend"));
  }

  private hasLiveGrant(dir: string): boolean {
    try {
      return new GitDirForceGrantStore({ cwd: dir }).isLive();
    } catch {
      return false;
    }
  }

  private denyGrant(): ForceGateDecision {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Only the human can grant force. Ask them to run it themselves with the ! prefix, for example: ! flight-rules git force-grant --hours 4",
      },
    };
  }

  private askForForce(): ForceGateDecision {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason:
          "This command rewrites history with --force (push uses --force-with-lease). Approve this one call, or grant force for a while by running: ! flight-rules git force-grant --hours <n>",
      },
    };
  }
}
