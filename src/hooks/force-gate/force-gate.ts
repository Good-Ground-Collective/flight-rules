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
const flightRulesPackage = "@good-ground-collective/flight-rules";
const flightRulesProgram = /(^|\/)flight-rules$/;
const flightRulesScript = /(^|\/)flight-rules(\.mjs|\.js)?$/;
const shellProgram = /(^|\/)(bash|sh|zsh|dash|ksh)$/;
const maxUnwrapDepth = 3;
const globalOptionsWithValue = new Set(["--tracker", "--repository"]);
const prefixValueOptions: Record<string, ReadonlySet<string>> = {
  env: new Set(["-u", "--unset", "-C", "--chdir", "-S", "--split-string"]),
  sudo: new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-R", "-T", "-U", "--user", "--group", "--host", "--prompt"]),
  nice: new Set(["-n", "--adjustment"]),
  xargs: new Set(["-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a", "--max-args", "--max-procs", "--delimiter"]),
  time: new Set(["-f", "-o", "--format", "--output"]),
  command: new Set(),
  exec: new Set(["-a"]),
  nohup: new Set(),
  builtin: new Set(),
};
const npxValueOptions = new Set(["-p", "--package", "-c", "--call", "--prefix", "--userconfig", "--cache", "--registry"]);
const nodeValueOptions = new Set(["-r", "--require", "--import", "--loader", "--experimental-loader", "--conditions", "-C"]);

export interface GitVerb {
  name: string;
  args: string[];
}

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
    const verbs = this.gitVerbs(segments, 0);

    if (verbs.some((verb) => verb.name === "force-grant")) return this.denyGrant();
    if (!verbs.some((verb) => this.forces(verb))) return undefined;

    const dir = parsed.data.cwd ?? this.env["CLAUDE_PROJECT_DIR"];
    if (dir !== undefined && this.hasLiveGrant(dir)) return undefined;
    return this.askForForce();
  }

  /** The flight-rules git verbs one simple command runs, looking through the same wrappers `decide` does. */
  verbsOf(tokens: string[]): GitVerb[] {
    return this.segmentVerbs(tokens, 0);
  }

  private gitVerbs(segments: ShellSegment[], depth: number): GitVerb[] {
    return segments.flatMap((segment) => this.segmentVerbs(segment.tokens, depth));
  }

  /**
   * The flight-rules git verbs a simple command runs, looking through the
   * wrappers an agent could put in front of it: command prefixes, `npx`,
   * `node <script>`, and shells or `eval` running a string, which is parsed
   * again up to a small depth.
   */
  private segmentVerbs(tokens: string[], depth: number): GitVerb[] {
    if (depth > maxUnwrapDepth) return [];
    const rest = [...tokens];
    while (rest[0] !== undefined && assignmentToken.test(rest[0])) rest.shift();
    const program = rest.shift();
    if (program === undefined) return [];
    const base = program.slice(program.lastIndexOf("/") + 1);

    if (flightRulesProgram.test(program)) return this.verbAfterGlobalOptions(rest);
    if (Object.hasOwn(prefixValueOptions, base)) return this.segmentVerbs(this.skipPrefixOptions(base, rest), depth);
    if (base === "eval") return this.reparse(rest.join(" "), depth);
    if (shellProgram.test(program)) return this.reparse(this.shellScript(rest), depth);
    if (base === "node") return this.nodeScriptVerbs(rest);
    if (base === "npx") return this.npxVerbs(rest);
    return [];
  }

  private reparse(script: string | undefined, depth: number): GitVerb[] {
    if (script === undefined) return [];
    try {
      return this.gitVerbs(ShellCommandParser.parse(script, this.env), depth + 1);
    } catch {
      return [];
    }
  }

  private shellScript(args: string[]): string | undefined {
    const flag = args.findIndex((arg) => /^-[A-Za-z]*c[A-Za-z]*$/.test(arg));
    return flag === -1 ? undefined : args[flag + 1];
  }

  private skipPrefixOptions(wrapper: string, args: string[]): string[] {
    const valued = prefixValueOptions[wrapper] ?? new Set<string>();
    let index = 0;
    for (let arg = args[index]; arg !== undefined; arg = args[index]) {
      if (arg === "--") {
        index++;
        break;
      }
      if (valued.has(arg)) index += 2;
      else if (arg.startsWith("-") || (wrapper === "env" && assignmentToken.test(arg))) index++;
      else break;
    }
    return args.slice(index);
  }

  private skipOptions(args: string[], valued: ReadonlySet<string>): string[] {
    let index = 0;
    for (let arg = args[index]; arg !== undefined && arg.startsWith("-"); arg = args[index]) {
      index += valued.has(arg) ? 2 : 1;
    }
    return args.slice(index);
  }

  private verbAfterGlobalOptions(args: string[]): GitVerb[] {
    const [git, name, ...rest] = this.skipOptions(args, globalOptionsWithValue);
    if (git !== "git" || name === undefined) return [];
    return [{ name, args: rest }];
  }

  private nodeScriptVerbs(args: string[]): GitVerb[] {
    const [script, ...rest] = this.skipOptions(args, nodeValueOptions);
    if (script === undefined || !flightRulesScript.test(script)) return [];
    return this.verbAfterGlobalOptions(rest);
  }

  private npxVerbs(args: string[]): GitVerb[] {
    const [spec, ...rest] = this.skipOptions(args, npxValueOptions);
    if (spec === undefined) return [];
    const name = spec.replace(/(?<=.)@[^/]*$/, "");
    if (name !== flightRulesPackage && name !== "flight-rules") return [];
    return this.verbAfterGlobalOptions(rest);
  }

  private forces(verb: GitVerb): boolean {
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
