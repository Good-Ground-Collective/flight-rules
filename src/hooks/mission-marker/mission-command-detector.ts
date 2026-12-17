import { MissionIdSchema, MissionScopeSchema, type MissionScope } from "./mission-marker.schema.js";

export type MissionCommand =
  | { kind: "start"; scope: MissionScope; id: string }
  | { kind: "stop"; target?: { scope: MissionScope; id: string }; session?: string };

type Segment = { words: string[]; operator: string | undefined };

const commandName = /(^|\/)flight-rules$/;
const environmentAssignment = /^[A-Za-z_][A-Za-z0-9_]*=/;
const redirectWithTarget = /^\d*(?:>>?|<)&?\S+$/;
const redirectAwaitingTarget = /^\d*(?:>>?|<)$/;

/**
 * Finds `flight-rules mission start <scope> <id> [--options]` and
 * `flight-rules mission stop [<scope> <id>] [--session <id>]` in a shell command line, in command order. Only the overall exit
 * status is known, so a command counts only when its success is implied by
 * it: no `||` anywhere, and only `&&` between it and the end of the line.
 * Words inside quotes and heredoc bodies are never commands.
 */
export class MissionCommandDetector {
  detect(commandLine: string): MissionCommand[] {
    const segments = this.tokenize(commandLine.trimEnd());
    if (segments.some((segment) => segment.operator === "||")) return [];

    const commands: MissionCommand[] = [];
    segments.forEach((segment, index) => {
      const command = this.match(segment.words);
      if (command === undefined) return;
      if (segments[index - 1]?.operator === "|") return;
      const reachedOnlyThroughAnd = segments.slice(index).every((later) => later.operator === undefined || later.operator === "&&");
      if (reachedOnlyThroughAnd) commands.push(command);
    });
    return commands;
  }

  private match(words: string[]): MissionCommand | undefined {
    const [binary, noun, verb, ...rest] = this.withoutRedirects(this.withoutLeadingAssignments(words));
    if (binary === undefined || !commandName.test(binary) || noun !== "mission") return undefined;
    if (verb === "stop") return this.matchStop(rest);
    if (verb !== "start" || rest.length < 2) return undefined;
    if (rest.length > 2 && !(rest[2] ?? "").startsWith("--")) return undefined;

    const scope = MissionScopeSchema.safeParse(rest[0]);
    const id = MissionIdSchema.safeParse(rest[1]);
    return scope.success && id.success ? { kind: "start", scope: scope.data, id: id.data } : undefined;
  }

  /** `stop` takes no arguments or a scope and an ID, and `--session <id>` or `--session=<id>` before, between or after them. */
  private matchStop(args: string[]): MissionCommand | undefined {
    const positional: string[] = [];
    let session: string | undefined;
    for (let index = 0; index < args.length; index += 1) {
      const word = args[index] ?? "";
      let value: string | undefined;
      if (word === "--session") {
        value = args[++index];
      } else if (word.startsWith("--session=")) {
        value = word.slice("--session=".length);
      } else {
        positional.push(word);
        continue;
      }
      if (session !== undefined || value === undefined || value === "" || value.startsWith("--")) return undefined;
      session = value;
    }

    const sessionPart = session === undefined ? {} : { session };
    if (positional.length === 0) return { kind: "stop", ...sessionPart };
    const target = positional.length === 2 ? this.scopeAndId(positional) : undefined;
    return target === undefined ? undefined : { kind: "stop", target, ...sessionPart };
  }

  private scopeAndId(words: string[]): { scope: MissionScope; id: string } | undefined {
    const scope = MissionScopeSchema.safeParse(words[0]);
    const id = MissionIdSchema.safeParse(words[1]);
    return scope.success && id.success ? { scope: scope.data, id: id.data } : undefined;
  }

  private withoutLeadingAssignments(words: string[]): string[] {
    let index = 0;
    while (index < words.length && environmentAssignment.test(words[index] ?? "")) index += 1;
    return words.slice(index);
  }

  private withoutRedirects(words: string[]): string[] {
    const kept: string[] = [];
    for (let index = 0; index < words.length; index += 1) {
      const word = words[index] ?? "";
      if (redirectAwaitingTarget.test(word)) index += 1;
      else if (!redirectWithTarget.test(word)) kept.push(word);
    }
    return kept;
  }

  /**
   * One quote-, comment- and heredoc-aware pass that yields every command
   * segment with its words and the operator that ends it. Quote characters are
   * removed from words, so a quoted phrase stays a single word. A heredoc body
   * belongs to the segment that opened it, and a newline that ends nothing,
   * such as one after `&&`, is a continuation.
   */
  private tokenize(text: string): Segment[] {
    const segments: Segment[] = [];
    let words: string[] = [];
    let current = "";
    let quote: string | undefined;
    let hasContent = false;
    let quotedWord = false;
    const heredocs: { terminator: string; stripTabs: boolean }[] = [];

    const flushWord = (): void => {
      if (hasContent) words.push(current);
      current = "";
      hasContent = false;
      quotedWord = false;
    };
    const endSegment = (operator: string): void => {
      flushWord();
      segments.push({ words, operator });
      words = [];
    };

    for (let index = 0; index < text.length; index += 1) {
      const char = text[index] ?? "";
      if (quote !== undefined) {
        if (char === quote) quote = undefined;
        else if (char === "\\" && quote === '"' && index + 1 < text.length) current += text[++index] ?? "";
        else current += char;
        hasContent = true;
      } else if (char === "'" || char === '"') {
        quote = char;
        hasContent = true;
        quotedWord = true;
      } else if (char === "\\" && text[index + 1] === "\n") {
        index += 1;
      } else if (char === "\\" && index + 1 < text.length) {
        current += char + (text[++index] ?? "");
        hasContent = true;
      } else if (char === "#" && !hasContent) {
        while (index + 1 < text.length && text[index + 1] !== "\n") index += 1;
      } else if (char === "<" && text[index + 1] === "<" && text[index + 2] !== "<" && text[index - 1] !== "<") {
        flushWord();
        index = this.readHeredocDelimiter(text, index + 2, heredocs) - 1;
      } else if ((char === ">" || char === "<") && hasContent && (quotedWord || !/^\d+$/.test(current)) && !/[<>]$/.test(current)) {
        flushWord();
        current = char;
        hasContent = true;
      } else if (char === "&" && (text[index - 1] === ">" || text[index - 1] === "<" || text[index + 1] === ">")) {
        current += char;
        hasContent = true;
      } else if (char === "&" || char === "|") {
        if (text[index + 1] === char) {
          index += 1;
          endSegment(char + char);
        } else {
          if (char === "|" && text[index + 1] === "&") index += 1;
          endSegment(char);
        }
      } else if (char === "\n") {
        index = this.skipHeredocBodies(text, index, heredocs.splice(0));
        if (index < text.length && (hasContent || words.length > 0)) endSegment(char);
      } else if (char === ";") {
        endSegment(char);
      } else if (/\s/.test(char)) {
        flushWord();
      } else {
        current += char;
        hasContent = true;
      }
    }
    flushWord();
    segments.push({ words, operator: undefined });
    return segments;
  }

  /** Reads the delimiter after `<<` or `<<-`, queues it, and returns the index just past it. */
  private readHeredocDelimiter(text: string, from: number, heredocs: { terminator: string; stripTabs: boolean }[]): number {
    let index = from;
    const stripTabs = text[index] === "-";
    if (stripTabs) index += 1;
    while (text[index] === " " || text[index] === "\t") index += 1;
    let terminator = "";
    while (index < text.length && !/[\s;&|<>]/.test(text[index] ?? "")) {
      const char = text[index] ?? "";
      if (char !== "'" && char !== '"' && char !== "\\") terminator += char;
      index += 1;
    }
    if (terminator !== "") heredocs.push({ terminator, stripTabs });
    return index;
  }

  /** Skips each queued heredoc body after the newline at `index`, returning the index of the newline that ends the last terminator line, or the text's end. */
  private skipHeredocBodies(text: string, index: number, heredocs: { terminator: string; stripTabs: boolean }[]): number {
    let position = index;
    for (const heredoc of heredocs) {
      for (;;) {
        if (position >= text.length) return text.length;
        const lineEnd = text.indexOf("\n", position + 1);
        const line = text.slice(position + 1, lineEnd === -1 ? text.length : lineEnd);
        position = lineEnd === -1 ? text.length : lineEnd;
        if ((heredoc.stripTabs ? line.replace(/^\t+/, "") : line) === heredoc.terminator) break;
      }
    }
    return position;
  }
}
