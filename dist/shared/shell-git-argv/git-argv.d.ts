import type { ShellSegment } from "./shell-segment.js";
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
/**
 * The parts of one `git` invocation that matter before it runs: the
 * subcommand, its arguments, and the directory git will work in after every
 * `-C` option is applied in order.
 */
export declare class GitArgv {
    /** The global options written between `git` and the subcommand. */
    readonly globals: string[];
    /** The git subcommand, or undefined when the invocation names none. */
    readonly subcommand: string | undefined;
    /** The tokens after the subcommand. */
    readonly args: string[];
    /** The working directory after cumulative `-C` options, or undefined when it is not known statically. */
    readonly dir: string | undefined;
    private readonly argsUnresolved;
    private constructor();
    /** The `-F x`, `-Fx`, `--file x` or `--file=x` message file, or undefined when none is named. */
    messageFile(): GitMessageFile | undefined;
    /** Every `-m` and `-F` flag before a bare `--`, in the order written. */
    messageFlags(): GitMessageFlag[];
    /** The absolute location of a message file named relative to the effective directory, or undefined when it cannot be known. */
    resolveMessagePath(value: string): string | undefined;
    private messageFlagAt;
    private locate;
    /** The git invocation in `segment`, or undefined when the segment runs another program. `cwd` is where the command starts. */
    static from(segment: ShellSegment, cwd: string | undefined): GitArgv | undefined;
    private static applyDirectory;
}
