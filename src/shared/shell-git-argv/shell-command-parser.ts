import type { ShellSegment } from "./shell-segment.js";

interface PendingHeredoc {
  delimiter: string;
  stripsTabs: boolean;
}

interface ShellCommandParserProps {
  command: string;
  env: Record<string, string | undefined>;
}

const assignmentToken = /^[A-Za-z_][A-Za-z0-9_]*=/;
const exportOperand = /^[A-Za-z_][A-Za-z0-9_]*(=|$)/;
const variableName = /^[A-Za-z_][A-Za-z0-9_]*/;
const heredocStop = /[\s;&|()<>]/;

/**
 * Reads a shell command line the way a static reviewer would: quotes and
 * heredoc bodies hide their text from the command list, and `NAME=value`
 * assignments earlier in the line, then the given environment, expand
 * `$NAME` and `${NAME}` later on. A word that depends on an unknown variable
 * or on a command substitution is flagged unresolved and never expanded to
 * an empty string.
 */
export class ShellCommandParser {
  private readonly command: string;
  private readonly env: Record<string, string | undefined>;
  private readonly segments: ShellSegment[] = [];
  private readonly variables = new Map<string, string | undefined>();
  private pendingHeredocs: PendingHeredoc[] = [];
  private tokens: string[] = [];
  private unresolved: boolean[] = [];
  private word = "";
  private wordOpen = false;
  private wordUnresolved = false;
  private index = 0;

  private constructor(props: ShellCommandParserProps) {
    this.command = props.command;
    this.env = props.env;
  }

  private run(): ShellSegment[] {
    while (this.index < this.command.length) this.step();
    this.endSegment();
    return this.segments;
  }

  private step(): void {
    const c = this.command.charAt(this.index);

    if (c === " " || c === "\t" || c === "\r") {
      this.endWord();
      this.index++;
    } else if (c === "\n") {
      this.endSegment();
      this.index++;
      this.skipHeredocBodies();
    } else if (c === "\\") {
      this.readEscape();
    } else if (c === "'") {
      this.readSingleQuoted();
    } else if (c === '"') {
      this.readDoubleQuoted();
    } else if (c === "#" && !this.wordOpen) {
      this.skipComment();
    } else if (this.command.startsWith("<<<", this.index)) {
      this.append("<<<");
      this.index += 3;
    } else if (this.command.startsWith("<<", this.index)) {
      this.readHeredocMarker();
    } else if (this.command.startsWith("$(", this.index)) {
      this.beginSubstitution(2);
    } else if (c === "`") {
      this.beginSubstitution(1);
    } else if (c === "$") {
      this.readExpansion();
    } else if (c === "&" || c === "|" || c === ";" || c === "(" || c === ")") {
      this.endSegment();
      this.index++;
    } else {
      this.append(c);
      this.index++;
    }
  }

  private append(text: string): void {
    this.word += text;
    this.wordOpen = true;
  }

  private endWord(): void {
    if (!this.wordOpen) return;
    this.tokens.push(this.word);
    this.unresolved.push(this.wordUnresolved);
    this.word = "";
    this.wordOpen = false;
    this.wordUnresolved = false;
  }

  private endSegment(): void {
    this.endWord();
    if (this.tokens.length === 0) return;
    this.segments.push({ tokens: this.tokens, unresolved: this.unresolved });
    this.recordAssignments(this.tokens, this.unresolved);
    this.tokens = [];
    this.unresolved = [];
  }

  private recordAssignments(tokens: string[], unresolved: boolean[]): void {
    const exported = tokens[0] === "export";
    const operands = exported ? tokens.slice(1) : tokens;
    const accepted = exported ? exportOperand : assignmentToken;
    if (operands.length === 0 || !operands.every((token) => accepted.test(token))) return;

    const offset = tokens.length - operands.length;
    operands.forEach((token, i) => {
      const equals = token.indexOf("=");
      if (equals === -1) return;
      this.variables.set(token.slice(0, equals), unresolved[i + offset] ? undefined : token.slice(equals + 1));
    });
  }

  private readEscape(): void {
    const next = this.command.charAt(this.index + 1);
    if (next === "\n") {
      this.index += 2;
    } else if (next === "") {
      this.index++;
    } else {
      this.append(next);
      this.index += 2;
    }
  }

  private readSingleQuoted(): void {
    const close = this.command.indexOf("'", this.index + 1);
    const end = close === -1 ? this.command.length : close;
    this.append(this.command.slice(this.index + 1, end));
    this.index = end + 1;
  }

  private readDoubleQuoted(): void {
    this.wordOpen = true;
    this.index++;

    while (this.index < this.command.length) {
      const c = this.command.charAt(this.index);
      if (c === '"') {
        this.index++;
        return;
      }
      if (c === "\\") {
        this.readDoubleQuotedEscape();
      } else if (this.command.startsWith("$(", this.index)) {
        this.skipSubstitution();
      } else if (c === "`") {
        this.skipBackticks();
      } else if (c === "$") {
        this.readExpansion();
      } else {
        this.append(c);
        this.index++;
      }
    }
  }

  private readDoubleQuotedEscape(): void {
    const next = this.command.charAt(this.index + 1);
    if (next === "\n") {
      this.index += 2;
    } else if (next === '"' || next === "\\" || next === "$" || next === "`") {
      this.append(next);
      this.index += 2;
    } else {
      this.append("\\");
      this.index++;
    }
  }

  private skipSubstitution(): void {
    this.wordUnresolved = true;
    let depth = 1;
    this.index += 2;
    while (this.index < this.command.length && depth > 0) {
      const c = this.command.charAt(this.index);
      if (c === "(") depth++;
      if (c === ")") depth--;
      this.index++;
    }
  }

  private skipBackticks(): void {
    this.wordUnresolved = true;
    const close = this.command.indexOf("`", this.index + 1);
    this.index = close === -1 ? this.command.length : close + 1;
  }

  private beginSubstitution(width: number): void {
    this.wordUnresolved = true;
    this.wordOpen = true;
    this.endSegment();
    this.index += width;
  }

  private readExpansion(): void {
    const rest = this.command.slice(this.index + 1);

    if (rest.startsWith("{")) {
      const close = rest.indexOf("}");
      const inner = close === -1 ? rest.slice(1) : rest.slice(1, close);
      this.expand(variableName.exec(inner)?.[0] === inner ? inner : undefined, `\${${inner}}`);
      this.index += 1 + (close === -1 ? rest.length : close + 1);
      return;
    }

    const name = variableName.exec(rest)?.[0];
    if (name === undefined) {
      this.append("$");
      this.index++;
      return;
    }
    this.expand(name, `$${name}`);
    this.index += 1 + name.length;
  }

  private expand(name: string | undefined, source: string): void {
    const value = name === undefined ? undefined : this.variables.has(name) ? this.variables.get(name) : this.env[name];
    if (value === undefined) {
      this.append(source);
      this.wordUnresolved = true;
      return;
    }
    this.append(value);
  }

  private skipComment(): void {
    const newline = this.command.indexOf("\n", this.index);
    this.index = newline === -1 ? this.command.length : newline;
  }

  private readHeredocMarker(): void {
    this.index += 2;
    const stripsTabs = this.command.charAt(this.index) === "-";
    if (stripsTabs) this.index++;
    while (this.command.charAt(this.index) === " " || this.command.charAt(this.index) === "\t") this.index++;

    const delimiter = this.readHeredocDelimiter();
    if (delimiter !== "") this.pendingHeredocs.push({ delimiter, stripsTabs });
  }

  private readHeredocDelimiter(): string {
    let delimiter = "";
    while (this.index < this.command.length) {
      const c = this.command.charAt(this.index);
      if (c === "'" || c === '"') {
        const close = this.command.indexOf(c, this.index + 1);
        const end = close === -1 ? this.command.length : close;
        delimiter += this.command.slice(this.index + 1, end);
        this.index = end + 1;
      } else if (c === "\\") {
        delimiter += this.command.charAt(this.index + 1);
        this.index += 2;
      } else if (heredocStop.test(c)) {
        break;
      } else {
        delimiter += c;
        this.index++;
      }
    }
    return delimiter;
  }

  private skipHeredocBodies(): void {
    for (const heredoc of this.pendingHeredocs) this.skipHeredocBody(heredoc);
    this.pendingHeredocs = [];
  }

  private skipHeredocBody(heredoc: PendingHeredoc): void {
    while (this.index < this.command.length) {
      const newline = this.command.indexOf("\n", this.index);
      const end = newline === -1 ? this.command.length : newline;
      const line = this.command.slice(this.index, end).replace(/\r$/, "");
      this.index = newline === -1 ? end : end + 1;
      if ((heredoc.stripsTabs ? line.replace(/^\t+/, "") : line) === heredoc.delimiter) return;
    }
  }

  /** The simple commands of `command`, in order, with variables expanded where they can be. */
  static parse(command: string, env: Record<string, string | undefined>): ShellSegment[] {
    return new ShellCommandParser({ command, env }).run();
  }
}
