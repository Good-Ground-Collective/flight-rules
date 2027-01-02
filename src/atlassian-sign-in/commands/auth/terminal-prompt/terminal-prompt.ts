export interface LineHandlers {
  onLine(line: string): void;
  /** Ctrl-C was pressed. */
  onInterrupt(): void;
}

export interface LineReading {
  close(): void;
}

/** A person at a terminal. */
export interface TerminalPrompt {
  /** Reads lines of any length, without showing them, until closed. */
  readHiddenLines(handlers: LineHandlers): LineReading;
  /** One shown answer to a question; `undefined` when the person ends the input or presses Ctrl-C. */
  ask(question: string): Promise<string | undefined>;
}
