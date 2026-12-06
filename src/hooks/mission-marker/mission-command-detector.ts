import { MissionIdSchema, MissionScopeSchema, type MissionScope } from "./mission-marker.schema.js";

export type MissionCommand = { kind: "start"; scope: MissionScope; id: string } | { kind: "stop" };

const commandName = /(^|\/)flight-rules$/;
const environmentAssignment = /^[A-Za-z_][A-Za-z0-9_]*=/;
const redirectWithTarget = /^\d*(?:>>?|<)&?\S+$/;
const redirectAwaitingTarget = /^\d*(?:>>?|<)$/;
const heredocStart = /<<-?\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_]+))/;

/**
 * Finds `flight-rules mission start <scope> <id>` and `flight-rules mission
 * stop` in a shell command line, as the whole command or one segment of a
 * compound one. Words inside quotes and heredoc bodies are never commands.
 */
export class MissionCommandDetector {
  detect(commandLine: string): MissionCommand | undefined {
    for (const segment of this.segments(this.withoutHeredocBodies(commandLine))) {
      const command = this.match(this.words(segment));
      if (command !== undefined) return command;
    }
    return undefined;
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

  private segments(commandLine: string): string[] {
    return this.scan(commandLine, true);
  }

  private words(segment: string): string[] {
    return this.scan(segment, false);
  }

  /**
   * One quote-aware pass: with `splitSegments` it cuts at unquoted `;`, `&`,
   * `|` and newlines, otherwise at unquoted whitespace. Quote characters are
   * removed from words, so a quoted phrase stays a single word.
   */
  private scan(text: string, splitSegments: boolean): string[] {
    const pieces: string[] = [];
    let current = "";
    let quote: string | undefined;
    let hasContent = false;

    const flush = (): void => {
      if (hasContent) pieces.push(current);
      current = "";
      hasContent = false;
    };

    for (let index = 0; index < text.length; index += 1) {
      const char = text[index] ?? "";
      if (quote !== undefined) {
        if (char === quote) quote = undefined;
        else if (char === "\\" && quote === '"' && index + 1 < text.length) current += splitSegments ? char + (text[++index] ?? "") : (text[++index] ?? "");
        else current += splitSegments ? this.shield(char) : char;
        hasContent = true;
      } else if (char === "'" || char === '"') {
        quote = char;
        hasContent = true;
        if (splitSegments) current += char;
      } else if (char === "\\" && index + 1 < text.length) {
        current += char + (text[++index] ?? "");
        hasContent = true;
      } else if (splitSegments ? /[;&|\n]/.test(char) : /\s/.test(char)) {
        if (splitSegments && char === "&" && (text[index - 1] === ">" || text[index - 1] === "<" || text[index + 1] === ">")) {
          current += char;
          hasContent = true;
        } else {
          flush();
        }
      } else {
        current += char;
        hasContent = true;
      }
    }
    flush();
    return pieces;
  }

  private shield(char: string): string {
    return /[;&|\n]/.test(char) ? " " : char;
  }
}
