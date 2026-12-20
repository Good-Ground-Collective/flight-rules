import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { AttributionStripper } from "../../shared/attribution-stripper/attribution-stripper.js";
import { GitArgv, type GitMessageFlag } from "../../shared/shell-git-argv/git-argv.js";
import { RawGitEmptyMessageError, RawGitMessageFileError, RawGitStdinReusedError } from "./raw-git-errors.js";
import { RawGitReasonSchema } from "./raw-git-reason.js";

const RawGitInvocationPropsSchema = z.object({
  args: z.array(z.string()).min(1, "git arguments are required"),
  reason: RawGitReasonSchema,
  coAuthor: z.string().optional().describe('A "Name <email>" credited with a Co-authored-by trailer on the commit or merge'),
  cwd: z.string().min(1).default(() => process.cwd()),
  readStdin: z.custom<() => string>((value) => typeof value === "function").default(() => () => readFileSync(0, "utf8")),
});

export type RawGitInvocationProps = z.input<typeof RawGitInvocationPropsSchema>;

/** The git arguments to run, a note for the person at the terminal, and the cleanup owed afterwards. */
export interface PreparedGitInvocation {
  args: string[];
  note: string | undefined;
  /** Whether the command makes a commit, so the acting identity applies to it. */
  commits: boolean;
  cleanup(): void;
}

const trailerKey = "Flight-Rules-Raw";

/**
 * A raw git command line made safe to run: commit and merge messages lose
 * Claude attribution, including inside `-F` files, which are read and copied
 * to a temporary file so the original is never touched, and the reason is
 * recorded on the commit as a `Flight-Rules-Raw` trailer. Reused messages
 * (`-c`, `-C`, `--fixup`, `--squash`, `--amend` alone) are left as they are,
 * and so is every command that writes no message.
 */
export class RawGitInvocation {
  private readonly args: string[];
  private readonly reason: string;
  private readonly coAuthor: string | undefined;
  private readonly cwd: string;
  private readonly readStdin: () => string;
  private readonly stripper = new AttributionStripper();
  private tempDirectory: string | undefined;
  private copyCount = 0;
  private stdinRead = false;

  constructor(props: RawGitInvocationProps) {
    const valid = RawGitInvocationPropsSchema.parse(props);
    this.args = valid.args;
    this.reason = valid.reason;
    this.coAuthor = valid.coAuthor;
    this.cwd = valid.cwd;
    this.readStdin = valid.readStdin;
  }

  prepare(): PreparedGitInvocation {
    const tokens = ["git", ...this.args];
    const argv = GitArgv.from({ tokens, unresolved: tokens.map(() => false) }, this.cwd);
    const subcommand = argv?.subcommand;
    if (argv === undefined || subcommand === undefined) return this.unchanged(undefined);
    const commits = subcommand === "commit" || subcommand === "merge";

    const flags = argv.messageFlags();
    if (!commits) return this.unchanged(subcommand);
    if (flags.length === 0) return this.unchanged(undefined, commits);

    try {
      const rewritten = this.rewriteMessageFlags(argv, flags, subcommand);
      return { args: [...argv.globals, subcommand, ...rewritten], note: undefined, commits, cleanup: () => this.cleanup() };
    } catch (error) {
      this.cleanup();
      throw error;
    }
  }

  private unchanged(subcommand: string | undefined, commits = false): PreparedGitInvocation {
    const note = subcommand === undefined ? undefined : `flight-rules: \`git ${subcommand}\` writes no message; plain git is fine.`;
    return { args: this.args, note, commits, cleanup: () => undefined };
  }

  private rewriteMessageFlags(argv: GitArgv, flags: GitMessageFlag[], subcommand: string): string[] {
    const out: string[] = [];
    let cursor = 0;
    let keptMessages = 0;
    for (const flag of flags) {
      out.push(...argv.args.slice(cursor, flag.start));
      cursor = flag.start + flag.width;
      if (flag.leading !== "") out.push(`-${flag.leading}`);
      if (flag.kind === "message") {
        const text = this.stripper.strip(flag.value).trim();
        if (text !== "") {
          out.push("-m", text);
          keptMessages++;
        }
      } else {
        out.push("-F", this.copyWithoutAttribution(argv, flag.value, subcommand));
      }
    }
    if (flags.every((flag) => flag.kind === "message") && keptMessages === 0) throw new RawGitEmptyMessageError();

    const tail = argv.args.slice(cursor);
    const separator = tail.indexOf("--");
    const beforeSeparator = separator === -1 ? tail : tail.slice(0, separator);
    const fromSeparator = separator === -1 ? [] : tail.slice(separator);
    out.push(...beforeSeparator);

    if (subcommand === "commit") out.push(...this.trailers().flatMap((trailer) => ["--trailer", trailer]));
    else if (flags.every((flag) => flag.kind === "message")) out.push("-m", this.trailers().join("\n"));
    out.push(...fromSeparator);
    return out;
  }

  private copyWithoutAttribution(argv: GitArgv, value: string, subcommand: string): string {
    const original = value === "-" ? this.readStandardInput() : this.readMessageFile(argv, value);
    const stripped = this.stripper.strip(original).trimEnd();
    const text = subcommand === "merge" ? `${stripped}\n\n${this.trailers().join("\n")}\n` : `${stripped}\n`;
    this.tempDirectory ??= mkdtempSync(join(tmpdir(), "flight-rules-raw-"));
    const target = join(this.tempDirectory, `message-${this.copyCount++}.txt`);
    writeFileSync(target, text);
    return target;
  }

  private readStandardInput(): string {
    if (this.stdinRead) throw new RawGitStdinReusedError();
    this.stdinRead = true;
    try {
      return this.readStdin();
    } catch (cause) {
      throw new RawGitMessageFileError({ messageFile: "-", cause });
    }
  }

  private readMessageFile(argv: GitArgv, value: string): string {
    const path = argv.resolveMessagePath(value) ?? value;
    try {
      return readFileSync(path, "utf8");
    } catch (cause) {
      throw new RawGitMessageFileError({ messageFile: path, cause });
    }
  }

  private trailers(): string[] {
    return [
      `${trailerKey}: ${this.reason}`,
      ...(this.coAuthor === undefined ? [] : [`Co-authored-by: ${this.coAuthor}`]),
    ];
  }

  private cleanup(): void {
    if (this.tempDirectory === undefined) return;
    rmSync(this.tempDirectory, { recursive: true, force: true });
    this.tempDirectory = undefined;
  }
}
