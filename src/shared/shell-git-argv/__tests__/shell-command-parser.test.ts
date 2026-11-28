import { describe, expect, it } from "vitest";
import { ShellCommandParser } from "../shell-command-parser.js";

const tokensOf = (command: string, env: Record<string, string | undefined> = {}): string[][] =>
  ShellCommandParser.parse(command, env).map((segment) => segment.tokens);

describe("ShellCommandParser", () => {
  it("splits on operators, newlines and groupings outside quotes", () => {
    expect(tokensOf("a 1 && b 2 || c; d | e\nf (g)")).toEqual([["a", "1"], ["b", "2"], ["c"], ["d"], ["e"], ["f"], ["g"]]);
  });

  it("keeps quoted text together and literal", () => {
    expect(tokensOf(`echo "a b" 'c && d' e\\ f ""`)).toEqual([["echo", "a b", "c && d", "e f", ""]]);
  });

  it("expands variables from earlier assignments, then the environment", () => {
    expect(tokensOf('S=/x; T="$S/y z"; use $S ${T} "$E"', { E: "env", S: "ignored" })).toEqual([
      ["S=/x"],
      ["T=/x/y z"],
      ["use", "/x", "/x/y z", "env"],
    ]);
  });

  it("carries export assignments forward", () => {
    expect(tokensOf("export A=1 B=2 && echo $A$B")[1]).toEqual(["echo", "12"]);
  });

  it("does not expand inside single quotes or after a backslash", () => {
    expect(tokensOf("A=1; echo '$A' \\$A")[1]).toEqual(["echo", "$A", "$A"]);
  });

  it("flags unknown variables and substitutions instead of expanding them", () => {
    const [segment] = ShellCommandParser.parse('x $NOPE/m "${NOPE}" "$(date)" "`date`" plain', {});
    expect(segment?.unresolved).toEqual([false, true, true, true, true, false]);
  });

  it("treats a variable assigned from a substitution as unresolved", () => {
    const segments = ShellCommandParser.parse("S=$(mktemp); use $S", { S: "/env" });
    expect(segments.at(-1)).toEqual({ tokens: ["use", "$S"], unresolved: [false, true] });
  });

  it("expands a variable set to the empty string to nothing", () => {
    expect(tokensOf('E=""; echo "$E/m"')[1]).toEqual(["echo", "/m"]);
  });

  it("splits at a command substitution so its command is visible", () => {
    expect(tokensOf("echo $(git status)")).toEqual([["echo", ""], ["git", "status"]]);
  });

  it("skips heredoc bodies up to the terminator", () => {
    expect(tokensOf("cat <<'EOF' > f\nx y\nEOF\nnext")).toEqual([["cat", ">", "f"], ["next"]]);
    expect(tokensOf("cat <<-EOF\n\tbody\n\tEOF\nnext")).toEqual([["cat"], ["next"]]);
    expect(tokensOf('cat <<"EOF"\nbody\nEOF\nnext')).toEqual([["cat"], ["next"]]);
  });

  it("consumes an unterminated heredoc to the end", () => {
    expect(tokensOf("cat <<EOF\nbody\nmore")).toEqual([["cat"]]);
  });

  it("does not treat a here-string as a heredoc", () => {
    expect(tokensOf("cat <<< word\nnext")).toEqual([["cat", "<<<", "word"], ["next"]]);
  });

  it("drops comments and joins line continuations", () => {
    expect(tokensOf("a b # c d\ne \\\nf")).toEqual([["a", "b"], ["e", "f"]]);
  });
});
