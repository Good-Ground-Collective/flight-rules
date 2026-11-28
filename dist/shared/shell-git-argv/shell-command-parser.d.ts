import type { ShellSegment } from "./shell-segment.js";
/**
 * Reads a shell command line the way a static reviewer would: quotes and
 * heredoc bodies hide their text from the command list, and `NAME=value`
 * assignments earlier in the line, then the given environment, expand
 * `$NAME` and `${NAME}` later on. A word that depends on an unknown variable
 * or on a command substitution is flagged unresolved and never expanded to
 * an empty string.
 */
export declare class ShellCommandParser {
    private readonly command;
    private readonly env;
    private readonly segments;
    private readonly variables;
    private pendingHeredocs;
    private tokens;
    private unresolved;
    private word;
    private wordOpen;
    private wordUnresolved;
    private index;
    private constructor();
    private run;
    private step;
    private append;
    private endWord;
    private endSegment;
    private recordAssignments;
    private readEscape;
    private readSingleQuoted;
    private readDoubleQuoted;
    private readDoubleQuotedEscape;
    private skipSubstitution;
    private skipBackticks;
    private beginSubstitution;
    private readExpansion;
    private expand;
    private skipComment;
    private readHeredocMarker;
    private readHeredocDelimiter;
    private skipHeredocBodies;
    private skipHeredocBody;
    /** The simple commands of `command`, in order, with variables expanded where they can be. */
    static parse(command: string, env: Record<string, string | undefined>): ShellSegment[];
}
