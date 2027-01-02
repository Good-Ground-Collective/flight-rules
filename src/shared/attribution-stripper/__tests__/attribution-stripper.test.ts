import { describe, expect, it } from "vitest";
import { AttributionStripper } from "../attribution-stripper.js";

const stripper = new AttributionStripper();

describe("AttributionStripper.strip", () => {
  it("removes Co-Authored-By Claude and Claude-Session trailers", () => {
    const message = [
      "feat(x): add y",
      "",
      "Body paragraph.",
      "",
      "Refs: FRT-1",
      "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>",
      "Claude-Session: https://claude.ai/code/session_014C94M4eKGUvY3HY8spwjo9",
    ].join("\n");
    expect(stripper.strip(message)).toBe("feat(x): add y\n\nBody paragraph.\n\nRefs: FRT-1");
  });

  it("removes a bare session link line from a PR body", () => {
    const body = "Summary.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/session_abc_123\n";
    expect(stripper.strip(body)).toBe("Summary.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n");
  });

  it("is case-insensitive on the trailer key", () => {
    expect(stripper.strip("x\n\nco-authored-by: Claude <noreply@anthropic.com>\n")).toBe("x\n");
  });

  it("keeps human co-authors and prose that mentions Claude", () => {
    const text = "Pairing with Claude on this.\n\nCo-Authored-By: Jane Doe <jane@acme.com>\n";
    expect(stripper.strip(text)).toBe(text);
  });

  it("leaves an inline session link inside a sentence", () => {
    const text = "See https://claude.ai/code/session_abc for the transcript.\n";
    expect(stripper.strip(text)).toBe(text);
  });

  it.each([
    ["between two paragraphs", "a\n\nClaude-Session: x\n\nb", "a\n\nb"],
    ["between two paragraphs, as two spaced trailers", "a\n\nClaude-Session: x\n\nClaude-Session: y\n\nb", "a\n\nb"],
    ["between two CRLF paragraphs", "a\r\n\r\nClaude-Session: x\r\n\r\nb", "a\r\n\r\nb"],
    ["directly above a following line", "a\n\nClaude-Session: x\nb", "a\n\nb"],
  ])("closes only the gap a trailer leaves %s", (_where, text, expected) => {
    expect(stripper.strip(text)).toBe(expected);
  });

  it.each([
    ["one trailer and a blank line", "Claude-Session: x\n\nReal text"],
    ["one trailer directly above", "Claude-Session: x\nReal text"],
    ["a CRLF trailer and a blank line", "Claude-Session: x\r\n\r\nReal text"],
    ["a CRLF trailer directly above", "Claude-Session: x\r\nReal text"],
    ["several trailers", "Co-Authored-By: Claude <noreply@anthropic.com>\nClaude-Session: x\n\nhttps://claude.ai/code/session_a\n\nReal text"],
  ])("starts with the following text after %s", (_case, text) => {
    expect(stripper.strip(text)).toBe("Real text");
  });

  it("keeps leading whitespace of text without attribution", () => {
    const text = "\n\n  indented";
    expect(stripper.strip(text)).toBe(text);
  });

  it.each([
    ["LF", "a\n\nClaude-Session: x\n", "a\n"],
    ["CRLF", "a\r\n\r\nClaude-Session: x\r\n", "a\r\n"],
  ])("leaves no blank line before %s trailers that end the text", (_breaks, text, expected) => {
    expect(stripper.strip(text)).toBe(expected);
  });

  const coAuthored = "Co-Authored-By: Claude <noreply@anthropic.com>";
  const url = "https://claude.ai/code/session_a";

  it.each([
    ["two spaced trailers and a final newline", `a\n\n${coAuthored}\n\nClaude-Session: x\n`, "a\n"],
    ["two spaced trailers", `a\n\n${coAuthored}\n\nClaude-Session: x`, "a"],
    ["three spaced trailers", `a\n\n${coAuthored}\n\nClaude-Session: x\n\n${url}\n`, "a\n"],
    ["two spaced CRLF trailers", `a\r\n\r\n${coAuthored}\r\n\r\nClaude-Session: x\r\n`, "a\r\n"],
    ["a session link with trailing spaces", `a\n\n${url}  \n`, "a\n"],
    ["a session link with trailing spaces above another trailer", `a\n\n${url}  \n\nClaude-Session: x`, "a"],
  ])("closes the gap above %s at the end of the text", (_case, text, expected) => {
    expect(stripper.strip(text)).toBe(expected);
  });

  it("closes the gap around a session link with trailing spaces between paragraphs", () => {
    expect(stripper.strip(`a\n\n${url}  \n\nb`)).toBe("a\n\nb");
  });

  it("keeps blank lines away from the removed trailer", () => {
    const code = "```\none\n\n\n\ntwo\n```";
    expect(stripper.strip(`${code}\n\nClaude-Session: x\n\nafter\n\n\n\nend`)).toBe(`${code}\n\nafter\n\n\n\nend`);
  });
});

describe("AttributionStripper.stripCommand", () => {
  it("rewrites a heredoc git commit", () => {
    const command = `git commit -F - <<'EOF'\nfix: y\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nEOF`;
    expect(stripper.stripCommand(command)).toBe("git commit -F - <<'EOF'\nfix: y\n\nEOF");
  });

  it.each([
    'gh pr create --body "x\nClaude-Session: https://claude.ai/code/session_a"',
    'gh pr edit 3 --body "x\nhttps://claude.ai/code/session_a"',
    'git add a && git commit -m "x\n\nCo-Authored-By: Claude <noreply@anthropic.com>"',
    'git merge -m "x\n\nCo-Authored-By: Claude <noreply@anthropic.com>" topic',
    'git -C sub merge --no-ff -m "x\n\nClaude-Session: https://claude.ai/code/session_a" topic',
    'flight-rules git raw --reason r -- commit -m "x\n\nClaude-Session: https://claude.ai/code/session_a"',
    'flight-rules git raw --reason "a; b | c & d" -- commit -m "x\n\nClaude-Session: https://claude.ai/code/session_a"',
    'flight-rules git raw --reason "a\nb" -- commit -m "x\n\nClaude-Session: https://claude.ai/code/session_a"',
  ])("rewrites %s", (command) => {
    expect(stripper.stripCommand(command)).toBeDefined();
  });

  it("keeps the closing quote of a quoted body", () => {
    expect(stripper.stripCommand('gh pr edit 3 --body "x\nhttps://claude.ai/code/session_a"')).toBe('gh pr edit 3 --body "x"');
  });

  it("recognises a single attribution line", () => {
    expect(stripper.isAttribution("Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")).toBe(true);
    expect(stripper.isAttribution("Claude-Session: https://claude.ai/code/session_x")).toBe(true);
    expect(stripper.isAttribution("Refs: FRT-1")).toBe(false);
    expect(stripper.isAttribution("Co-Authored-By: Jane <jane@acme.com>")).toBe(false);
  });

  it("returns undefined for commands that write no message", () => {
    expect(stripper.stripCommand('echo "Co-Authored-By: Claude <noreply@anthropic.com>" >> NOTES.md')).toBeUndefined();
    expect(stripper.stripCommand('cat > msg.txt <<EOF\nCo-Authored-By: Claude <x@anthropic.com>\nEOF')).toBeUndefined();
  });

  it("returns undefined when a commit carries no attribution", () => {
    expect(stripper.stripCommand('git commit -m "fix: y"')).toBeUndefined();
  });
});
