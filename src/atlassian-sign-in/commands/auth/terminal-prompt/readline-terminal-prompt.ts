import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { ReadlineTerminalPromptPropsSchema, type ReadlineTerminalPromptProps } from "./readline-terminal-prompt.schema.js";
import type { LineHandlers, LineReading, TerminalPrompt } from "./terminal-prompt.js";

/**
 * Reads through readline in terminal mode, which puts the terminal in raw mode: a terminal left in
 * line mode cuts a long pasted line short.
 */
export class ReadlineTerminalPrompt implements TerminalPrompt {
  private readonly input: NodeJS.ReadableStream;
  private readonly output: NodeJS.WritableStream;

  constructor(props: ReadlineTerminalPromptProps) {
    const parsed = ReadlineTerminalPromptPropsSchema.parse(props);
    this.input = parsed.input;
    this.output = parsed.output;
  }

  readHiddenLines(handlers: LineHandlers): LineReading {
    const discarded = new Writable({ write: (_chunk, _encoding, done) => done() });
    const lines = createInterface({ input: this.input, output: discarded, terminal: true, historySize: 0 });
    lines.on("line", (line) => handlers.onLine(line));
    lines.on("SIGINT", () => handlers.onInterrupt());

    return { close: () => lines.close() };
  }

  ask(question: string): Promise<string | undefined> {
    const lines = createInterface({ input: this.input, output: this.output, terminal: true, historySize: 0 });

    return new Promise((resolve) => {
      lines.once("close", () => resolve(undefined));
      lines.on("SIGINT", () => lines.close());
      lines.question(question, (answer) => {
        resolve(answer);
        lines.close();
      });
    });
  }
}
