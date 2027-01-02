import { type ReadlineTerminalPromptProps } from "./readline-terminal-prompt.schema.js";
import type { LineHandlers, LineReading, TerminalPrompt } from "./terminal-prompt.js";
/**
 * Reads through readline in terminal mode, which puts the terminal in raw mode: a terminal left in
 * line mode cuts a long pasted line short.
 */
export declare class ReadlineTerminalPrompt implements TerminalPrompt {
    private readonly input;
    private readonly output;
    constructor(props: ReadlineTerminalPromptProps);
    readHiddenLines(handlers: LineHandlers): LineReading;
    ask(question: string): Promise<string | undefined>;
}
