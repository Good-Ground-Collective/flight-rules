import { MissionIdSchema, MissionScopeSchema, type MissionScope } from "./mission-marker.schema.js";

export type MissionCommand = { kind: "start"; scope: MissionScope; id: string } | { kind: "stop" };

type Segment = { words: string[]; operator: string | undefined };

const commandName = /(^|\/)flight-rules$/;
const environmentAssignment = /^[A-Za-z_][A-Za-z0-9_]*=/;
const redirectWithTarget = /^\d*(?:>>?|<)&?\S+$/;
const redirectAwaitingTarget = /^\d*(?:>>?|<)$/;
const heredocStart = /<<-?\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_]+))/;

/**
 * Finds `flight-rules mission start <scope> <id>` and `flight-rules mission
 * stop` in a shell command line, in command order. Only the overall exit
 * status is known, so a command counts only when its success is implied by
 * it: no `||` anywhere, and only `&&` between it and the end of the line.
 * Words inside quotes and heredoc bodies are never commands.
 */
export class MissionCommandDetector {
  detect(commandLine: string): MissionCommand[] {
    const segments = this.tokenize(this.withoutHeredocBodies(commandLine).trimEnd());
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
    if (verb === "stop" && rest.length === 0) return { kind: "stop" };
    if (verb !== "start" || rest.length !== 2) return undefined;

    const scope = MissionScopeSchema.safeParse(rest[0]);
    const id = MissionIdSchema.safeParse(rest[1]);
    return scope.success && id.success ? { kind: "start", scope: scope.data, id: id.data } : undefined;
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

  private withoutHeredocBodies(commandLine: string): string {
    const lines = commandLine.split("\n");
    const kept: string[] = [];
    let terminator: string | undefined;
    for (const line of lines) {
      if (terminator !== undefined) {
        if (line.trim() === terminator) terminator = undefined;
        continue;
      }
      kept.push(line);
      const match = heredocStart.exec(line);
      if (match !== null) terminator = match[1] ?? match[2] ?? match[3];
    }
    return kept.join("\n");
  }

  /**
   * One quote-aware pass that yields every command segment with its words and
   * the operator that ends it. Quote characters are removed from words, so a
   * quoted phrase stays a single word and later words are never merged.
   */
  private tokenize(text: string): Segment[] {
    const segments: Segment[] = [];
    let words: string[] = [];
    let current = "";
    let quote: string | undefined;
    let hasContent = false;

    const flushWord = (): void => {
      if (hasContent) words.push(current);
      current = "";
      hasContent = false;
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
      } else if (char === "\\" && text[index + 1] === "\n") {
        index += 1;
      } else if (char === "\\" && index + 1 < text.length) {
        current += char + (text[++index] ?? "");
        hasContent = true;
      } else if (char === "#" && !hasContent) {
        while (index + 1 < text.length && text[index + 1] !== "\n") index += 1;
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
      } else if (char === ";" || char === "\n") {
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
}
