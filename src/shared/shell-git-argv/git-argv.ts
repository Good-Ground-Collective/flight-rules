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

/**
 * One message-carrying flag in a git invocation, in any spelling git accepts.
 * `start` and `width` locate its tokens in `args`; `leading` holds the boolean
 * short flags written in the same cluster, such as the `a` of `-am`.
 */
export interface GitMessageFlag {
  kind: "message" | "file";
  value: string;
  start: number;
  width: number;
  leading: string;
}

interface GitArgvProps {
  globals: string[];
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
  /** The global options written between `git` and the subcommand. */
  readonly globals: string[];
  /** The git subcommand, or undefined when the invocation names none. */
  readonly subcommand: string | undefined;
  /** The tokens after the subcommand. */
  readonly args: string[];
  /** The working directory after cumulative `-C` options, or undefined when it is not known statically. */
  readonly dir: string | undefined;
  private readonly argsUnresolved: boolean[];

  private constructor(props: GitArgvProps) {
    this.globals = props.globals;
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

  /** Every `-m` and `-F` flag before a bare `--`, in the order written. */
  messageFlags(): GitMessageFlag[] {
    const flags: GitMessageFlag[] = [];
    for (let i = 0; i < this.args.length; i++) {
      const arg = this.args[i] ?? "";
      if (arg === "--") break;
      const flag = this.messageFlagAt(arg, this.args[i + 1], i);
      if (flag === undefined) continue;
      flags.push(flag);
      i += flag.width - 1;
    }
    return flags;
  }

  /** The absolute location of a message file named relative to the effective directory, or undefined when it cannot be known. */
  resolveMessagePath(value: string): string | undefined {
    if (isAbsolute(value)) return value;
    if (this.dir === undefined) return undefined;
    return resolve(this.dir, value);
  }

  private messageFlagAt(arg: string, next: string | undefined, start: number): GitMessageFlag | undefined {
    const long = /^--(message|file)(?:=([\s\S]*))?$/.exec(arg);
    if (long !== null) {
      const kind = long[1] === "message" ? "message" : "file";
      if (long[2] !== undefined) return { kind, value: long[2], start, width: 1, leading: "" };
      if (next === undefined) return undefined;
      return { kind, value: next, start, width: 2, leading: "" };
    }
    const short = /^-([aenqvsiopz]*)([mF])([\s\S]*)$/.exec(arg);
    if (short === null) return undefined;
    const kind = short[2] === "m" ? "message" : "file";
    const leading = short[1] ?? "";
    const attached = short[3] ?? "";
    if (attached !== "") return { kind, value: attached, start, width: 1, leading };
    if (next === undefined) return undefined;
    return { kind, value: next, start, width: 2, leading };
  }

  private locate(value: string | undefined, unresolved: boolean): GitMessageFile | undefined {
    if (value === undefined) return undefined;
    if (unresolved || value === "-") return { path: value, resolved: false };
    const path = this.resolveMessagePath(value);
    return path === undefined ? { path: value, resolved: false } : { path, resolved: true };
  }

  /** The git invocation in `segment`, or undefined when the segment runs another program. `cwd` is where the command starts. */
  static from(segment: ShellSegment, cwd: string | undefined): GitArgv | undefined {
    const { tokens, unresolved } = segment;
    let i = 0;
    while (i < tokens.length && assignmentToken.test(tokens[i] ?? "")) i++;
    const program = tokens[i];
    if (program === undefined || !gitProgram.test(program)) return undefined;
    i++;

    const globalsStart = i;
    let dir = cwd;
    while (i < tokens.length && (tokens[i] ?? "").startsWith("-")) {
      if (tokens[i] === "-C") {
        dir = GitArgv.applyDirectory(dir, tokens[i + 1], unresolved[i + 1] ?? false);
      }
      i += optionsWithValue.has(tokens[i] ?? "") ? 2 : 1;
    }

    return new GitArgv({
      globals: tokens.slice(globalsStart, i),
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
