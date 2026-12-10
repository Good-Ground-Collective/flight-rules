import { readFileSync } from "node:fs";
import { z } from "zod";
import { createFlightRules } from "../../flight-rules/flight-rules.js";
import { GitArgv, type GitMessageFile } from "../../shared/shell-git-argv/git-argv.js";
import { ShellCommandParser } from "../../shared/shell-git-argv/shell-command-parser.js";
import type { ShellSegment } from "../../shared/shell-git-argv/shell-segment.js";

/** The fields of a Claude Code PreToolUse hook payload this guard reads. */
export const PreToolUseInputSchema = z.looseObject({
  tool_name: z.string().optional(),
  tool_input: z.looseObject({ command: z.string().optional() }).optional(),
  cwd: z.string().optional(),
  session_id: z.string().optional(),
  agent_id: z.string().optional(),
});

export interface PreToolUseDecision {
  hookSpecificOutput: {
    hookEventName: "PreToolUse";
    permissionDecision: "deny";
    permissionDecisionReason: string;
  };
}

export interface CommitGuardProps {
  /** Reports whether a directory has project-level flight-rules config; defaults to the config store's layers. */
  isConfigured?: (dir: string) => boolean;
  env?: Record<string, string | undefined>;
}

export const bypassVariable = "FLIGHT_RULES_RAW_GIT";

/**
 * Decides whether a Bash command an agent is about to run commits with a
 * hand-written message in a repo that uses flight-rules, and if so blocks it
 * with a reason pointing at `flight-rules git commit`. It never blocks
 * outside a flight-rules repo, never blocks a commit that writes no new
 * message (`--no-edit`), and honours `FLIGHT_RULES_RAW_GIT=1` as a deliberate
 * bypass. Command parsing is best-effort: anything it cannot read is allowed.
 */
export class CommitGuard {
  private readonly isConfigured: (dir: string) => boolean;
  private readonly env: Record<string, string | undefined>;

  constructor(props: CommitGuardProps = {}) {
    this.env = props.env ?? process.env;
    this.isConfigured =
      props.isConfigured ??
      ((dir) =>
        // User-scope config applies to every repo, so it alone doesn't count.
        createFlightRules({ cwd: dir, env: this.env })
          .configStore()
          .inspect()
          .layers.some((layer) => layer.present && layer.scope !== "user"));
  }

  decide(payload: unknown): PreToolUseDecision | undefined {
    const parsed = PreToolUseInputSchema.safeParse(payload);
    if (!parsed.success) return undefined;
    const input = parsed.data;
    if (input.tool_name !== "Bash") return undefined;
    const command = input.tool_input?.command;
    if (command === undefined) return undefined;
    if (!this.commitsWithMessage(command, input.cwd)) return undefined;

    const dir = this.env["CLAUDE_PROJECT_DIR"] ?? input.cwd;
    if (dir === undefined || !this.configured(dir)) return undefined;

    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: [
          "This repo uses flight-rules. Only `git commit` calls that write a message are guarded; push, merge, reset and `--no-edit` commits are not, so they need no bypass.",
          "Commit: flight-rules git commit --type <type> --scope <scope> --description \"<subject>\" --body-file <path-to-body.md> [--file <path>… | --all]",
          "Commit every tracked change: flight-rules git commit --all --type <type> --scope <scope> --description \"<subject>\" --body-file <path-to-body.md>",
          "Reword HEAD: flight-rules git commit --amend --type <type> --scope <scope> --description \"<subject>\"",
          "Bring a branch up to date: flight-rules git merge <ref>",
          "Where the harness only allows plain git, build the message with the CLI, then commit that file; inline the absolute path, because variables from earlier Bash calls are not visible to this guard:",
          "  flight-rules commit-message --type <type> --scope <scope> --description \"<subject>\" --body-file <path-to-body.md>",
          "  git commit --cleanup=whitespace -F <absolute printed path> --only -- <path>…",
          "If raw git is genuinely needed: flight-rules git raw --reason \"<why>\" -- <git args>",
        ].join("\n"),
      },
    };
  }

  /**
   * True when any segment of the command is a `git commit` that authors a
   * message by hand. A commit whose `-F`/`--file` message carries the CLI's
   * `Flight-Rules-Version` trailer came from `flight-rules commit-message`
   * and is not hand-written.
   */
  commitsWithMessage(command: string, cwd?: string): boolean {
    if (new RegExp(`(^|[\\s;&|(])(export\\s+)?${bypassVariable}=1\\b`).test(command)) return false;
    try {
      return ShellCommandParser.parse(command, this.env).some((segment) => this.isAuthoringCommit(segment, cwd));
    } catch {
      return false;
    }
  }

  private configured(dir: string): boolean {
    try {
      return this.isConfigured(dir);
    } catch {
      // Unreadable config never blocks a commit.
      return false;
    }
  }

  private isAuthoringCommit(segment: ShellSegment, cwd: string | undefined): boolean {
    const argv = GitArgv.from(segment, cwd);
    if (argv?.subcommand !== "commit") return false;
    if (argv.args.includes("--no-edit")) return false;
    const messageFile = argv.messageFile();
    return messageFile === undefined || !this.isCliMessage(messageFile);
  }

  private isCliMessage(file: GitMessageFile): boolean {
    if (!file.resolved) return false;
    try {
      return /^Flight-Rules-Version: /m.test(readFileSync(file.path, "utf8"));
    } catch {
      return false;
    }
  }
}
