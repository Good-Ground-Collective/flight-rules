import { type MissionScope } from "./mission-marker.schema.js";
export type MissionCommand = {
    kind: "start";
    scope: MissionScope;
    id: string;
} | {
    kind: "stop";
    target?: {
        scope: MissionScope;
        id: string;
    };
    session?: string;
};
/**
 * Finds `flight-rules mission start <scope> <id> [--options]` and
 * `flight-rules mission stop [<scope> <id>] [--session <id>]` in a shell command line, in command order. Only the overall exit
 * status is known, so a command counts only when its success is implied by
 * it: no `||` anywhere, and only `&&` between it and the end of the line.
 * Words inside quotes and heredoc bodies are never commands.
 */
export declare class MissionCommandDetector {
    detect(commandLine: string): MissionCommand[];
    private match;
    /** `stop` takes no arguments or a scope and an ID, and `--session <id>` or `--session=<id>` before, between or after them. */
    private matchStop;
    private scopeAndId;
    private withoutLeadingAssignments;
    private withoutRedirects;
    /**
     * One quote-, comment- and heredoc-aware pass that yields every command
     * segment with its words and the operator that ends it. Quote characters are
     * removed from words, so a quoted phrase stays a single word. A heredoc body
     * belongs to the segment that opened it, and a newline that ends nothing,
     * such as one after `&&`, is a continuation.
     */
    private tokenize;
    /** Reads the delimiter after `<<` or `<<-`, queues it, and returns the index just past it. */
    private readHeredocDelimiter;
    /** Skips each queued heredoc body after the newline at `index`, returning the index of the newline that ends the last terminator line, or the text's end. */
    private skipHeredocBodies;
}
