import { isAbsolute, resolve } from "node:path";
import type { ShellSegment } from "./shell-segment.js";

/** Global git options that take a separate value, so it is not mistaken for the subcommand. */
const optionsWithValue = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"]);
const assignmentToken = /^[A-Za-z_][A-Za-z0-9_]*=/;
const gitProgram = /(^|\/)git$/;

/**
 * A message file named by `-F` or `--file`. `path` is absolute when
 * `resolved` is true; otherwise it could not be located statically (an
 * unknown variable, a command substitution, standard input, or a relative
 * path with no known directory) and must not be read.
 */
export interface GitMessageFile {
  path: string;
  resolved: boolean;
}

interface GitArgvProps {
  subcommand: string | undefined;
  args: string[];
  argsUnresolved: boolean[];
  dir: string | undefined;
}

/**
 * The parts of one `git` invocation that matter before it runs: the
 * subcommand, its arguments, and the directory git will work in after every
 * `-C` option is applied in order.
 */
export class GitArgv {
  /** The git subcommand, or undefined when the invocation names none. */
  readonly subcommand: string | undefined;
  /** The tokens after the subcommand. */
  readonly args: string[];
  /** The working directory after cumulative `-C` options, or undefined when it is not known statically. */
  readonly dir: string | undefined;
  private readonly argsUnresolved: boolean[];

  private constructor(props: GitArgvProps) {
    this.subcommand = props.subcommand;
    this.args = props.args;
    this.argsUnresolved = props.argsUnresolved;
    this.dir = props.dir;
  }

  /** The `-F x`, `-Fx`, `--file x` or `--file=x` message file, or undefined when none is named. */
  messageFile(): GitMessageFile | undefined {
    for (let i = 0; i < this.args.length; i++) {
      const arg = this.args[i] ?? "";
      if (arg === "-F" || arg === "--file") return this.locate(this.args[i + 1], this.argsUnresolved[i + 1] ?? false);
      if (arg.startsWith("--file=")) return this.locate(arg.slice("--file=".length), this.argsUnresolved[i] ?? false);
      if (/^-F./.test(arg)) return this.locate(arg.slice(2), this.argsUnresolved[i] ?? false);
    }
    return undefined;
  }

  private locate(value: string | undefined, unresolved: boolean): GitMessageFile | undefined {
    if (value === undefined) return undefined;
    if (unresolved || value === "-") return { path: value, resolved: false };
    if (isAbsolute(value)) return { path: value, resolved: true };
    if (this.dir === undefined) return { path: value, resolved: false };
    return { path: resolve(this.dir, value), resolved: true };
  }

  /** The git invocation in `segment`, or undefined when the segment runs another program. `cwd` is where the command starts. */
  static from(segment: ShellSegment, cwd: string | undefined): GitArgv | undefined {
    const { tokens, unresolved } = segment;
    let i = 0;
    while (i < tokens.length && assignmentToken.test(tokens[i] ?? "")) i++;
    const program = tokens[i];
    if (program === undefined || !gitProgram.test(program)) return undefined;
    i++;

    let dir = cwd;
    while (i < tokens.length && (tokens[i] ?? "").startsWith("-")) {
      if (tokens[i] === "-C") {
        dir = GitArgv.applyDirectory(dir, tokens[i + 1], unresolved[i + 1] ?? false);
      }
      i += optionsWithValue.has(tokens[i] ?? "") ? 2 : 1;
    }

    return new GitArgv({
      subcommand: tokens[i],
      args: tokens.slice(i + 1),
      argsUnresolved: unresolved.slice(i + 1),
      dir,
    });
  }

  private static applyDirectory(base: string | undefined, value: string | undefined, unresolved: boolean): string | undefined {
    if (value === undefined || unresolved) return undefined;
    if (isAbsolute(value)) return value;
    return base === undefined ? undefined : resolve(base, value);
  }
}
