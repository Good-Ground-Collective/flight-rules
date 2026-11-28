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
 * The parts of one `git` invocation that matter before it runs: the
 * subcommand, its arguments, and the directory git will work in after every
 * `-C` option is applied in order.
 */
export declare class GitArgv {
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
    private locate;
    /** The git invocation in `segment`, or undefined when the segment runs another program. `cwd` is where the command starts. */
    static from(segment: ShellSegment, cwd: string | undefined): GitArgv | undefined;
    private static applyDirectory;
}
