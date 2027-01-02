const trailerText = String.raw`(?:Co-Authored-By:[^\r\n"']*(?:Claude|anthropic\.com)[^\r\n"']*|Claude-Session:[^\r\n"']*|https://claude\.ai/code/session_[A-Za-z0-9_-]+[ \t]*)`;
const lineEnd = String.raw`(?=["']?[ \t]*(?:\r?\n|$))`;

/**
 * Trailer lines that open the text, taken with the line breaks and blank lines
 * after them, so what follows becomes the first line.
 */
const openingBlock = new RegExp(String.raw`^(?:[ \t]*${trailerText}\r?\n(?:[ \t]*\r?\n)*)+`, "i");

/**
 * A block of trailers that ends a quoted argument or the whole text, taken
 * with the blank lines before it so no dangling paragraph break is left. A
 * final line break stays.
 */
const closingBlock = new RegExp(
  String.raw`(?:(?:\r?\n[ \t]*)+${trailerText})+(?=["'](?:\s|$)|(?:\r?\n)?$)`,
  "gi",
);

/**
 * Trailer lines with a blank line after them, taken with the blank lines
 * before them, so the gap they leave closes to the one that follows.
 */
const spacedBlock = new RegExp(
  String.raw`(?:(?:\r?\n[ \t]*)+${trailerText}${lineEnd})+(?=\r?\n[ \t]*\r?\n)`,
  "gi",
);

/**
 * Any other trailer line, taken with the line break before it. Each trailer
 * must fill its line up to an optional closing quote, so a mention of Claude
 * inside a sentence is never touched and a quoted `-m "…"` or `--body "…"`
 * keeps its closing quote.
 */
const attributionLine = new RegExp(String.raw`(?:^|\r?\n)[ \t]*${trailerText}${lineEnd}`, "gi");

/** Commands whose text carries a commit message or a PR body. */
const messageCommand =
  /(^|[\s;&|(])(?:git\b[^\n;&|]*\b(?:commit|merge)\b|gh\s+pr\s+(?:create|edit)\b|flight-rules\s+(?:git\s+(?:commit|raw)|pr\s+create)\b)/;

/**
 * Removes the attribution trailers Claude Code appends to commits and PR
 * bodies: `Co-Authored-By: Claude …`, `Claude-Session: …`, and a bare
 * claude.ai session link on its own line.
 */
export class AttributionStripper {
  strip(text: string): string {
    return text.replace(openingBlock, "").replace(closingBlock, "").replace(spacedBlock, "").replace(attributionLine, "");
  }

  /** The command with attribution removed, or undefined when it writes no message or carries none. */
  stripCommand(command: string): string | undefined {
    if (!messageCommand.test(command)) return undefined;
    const stripped = this.strip(command);
    return stripped === command ? undefined : stripped;
  }

  /** True when a single trailer line, such as one `--footer` value, is Claude attribution. */
  isAttribution(line: string): boolean {
    return this.strip(`\n${line.trim()}`) === "";
  }
}
