import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RawGitInvocation } from "../raw-git-invocation.js";
import { RawGitEmptyMessageError, RawGitMessageFileError, RawGitStdinReusedError } from "../raw-git-errors.js";

const attribution = "Co-Authored-By: Claude <noreply@anthropic.com>";
const trailer = ["--trailer", "Flight-Rules-Raw: r"];

describe("RawGitInvocation", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "fr-raw-invocation-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const prepare = (args: string[], extra: { readStdin?: () => string } = {}) =>
    new RawGitInvocation({ args, reason: "r", cwd: root, ...extra }).prepare();

  it.each([
    ["-m x -m attribution", ["commit", "-m", "x", "-m", attribution]],
    ["-mx", ["commit", "-mx", "-m", attribution]],
    ["--message x", ["commit", "--message", "x", "--message", attribution]],
    ["--message=x", ["commit", "--message=x", `--message=${attribution}`]],
    ["-m with one attributed value", ["commit", "-m", `x\n\n${attribution}`]],
  ])("strips and drops empty values for %s", (_name, args) => {
    const prepared = prepare(args);
    expect(prepared.args).toEqual(["commit", "-m", "x", ...trailer]);
    expect(prepared.note).toBeUndefined();
  });

  it("keeps other flags and the global options in place", () => {
    const prepared = prepare(["-C", root, "commit", "--amend", "-m", "x", "--allow-empty"]);
    expect(prepared.args).toEqual(["-C", root, "commit", "--amend", "-m", "x", "--allow-empty", ...trailer]);
  });

  it("keeps the all flag of a clustered -am", () => {
    expect(prepare(["commit", "-am", `x\n\n${attribution}`]).args).toEqual(["commit", "-a", "-m", "x", ...trailer]);
  });

  it("leaves text after a bare -- alone", () => {
    expect(prepare(["commit", "-m", "x", "--", "-mfile"]).args).toEqual(["commit", "-m", "x", ...trailer, "--", "-mfile"]);
  });

  it("puts the merge trailer before a bare --", () => {
    expect(prepare(["merge", "-m", "x", "topic", "--", "-mfile"]).args).toEqual([
      "merge", "-m", "x", "topic", "-m", "Flight-Rules-Raw: r", "--", "-mfile",
    ]);
  });

  it("rejects a message that is empty after attribution stripping", () => {
    expect(() => prepare(["commit", "-m", attribution])).toThrow(RawGitEmptyMessageError);
  });

  it("wraps a failed standard input read", () => {
    const readStdin = () => {
      throw new Error("EAGAIN");
    };
    expect(() => prepare(["commit", "-F", "-"], { readStdin })).toThrow(RawGitMessageFileError);
  });

  it("rejects a second -F - before reading again", () => {
    let reads = 0;
    const readStdin = () => `x${reads++}`;
    expect(() => prepare(["commit", "-F", "-", "-F", "-"], { readStdin })).toThrow(RawGitStdinReusedError);
    expect(reads).toBe(1);
  });

  it.each([
    ["-F path", (path: string) => ["-F", path]],
    ["-Fpath", (path: string) => [`-F${path}`]],
    ["--file path", (path: string) => ["--file", path]],
    ["--file=path", (path: string) => [`--file=${path}`]],
  ])("commits from an attribution-free copy of the file for %s", (_name, flag) => {
    const original = join(root, "msg.txt");
    writeFileSync(original, `feat: x\n\nbody\n\n${attribution}\n`);
    const prepared = prepare(["commit", ...flag(original)]);
    const copy = prepared.args[2] as string;

    expect(prepared.args.slice(0, 2)).toEqual(["commit", "-F"]);
    expect(prepared.args.slice(3)).toEqual(trailer);
    expect(copy).not.toBe(original);
    expect(readFileSync(copy, "utf8")).toBe("feat: x\n\nbody\n");
    expect(readFileSync(original, "utf8")).toContain(attribution);

    prepared.cleanup();
    expect(existsSync(copy)).toBe(false);
  });

  it("resolves a relative -F against the -C directories", () => {
    mkdirSync(join(root, "sub"));
    writeFileSync(join(root, "sub", "msg.txt"), `x\n${attribution}\n`);
    const prepared = prepare(["-C", "sub", "commit", "-F", "msg.txt"]);
    expect(readFileSync(prepared.args[4] as string, "utf8")).toBe("x\n");
    prepared.cleanup();
  });

  it("reads standard input for -F -", () => {
    const prepared = prepare(["commit", "-F", "-"], { readStdin: () => `x\n\n${attribution}\n` });
    expect(readFileSync(prepared.args[2] as string, "utf8")).toBe("x\n");
    prepared.cleanup();
  });

  it("fails on an unreadable message file", () => {
    expect(() => prepare(["commit", "-F", join(root, "missing.txt")])).toThrow(RawGitMessageFileError);
  });

  it("adds the trailer to a merge as a final -m paragraph", () => {
    const prepared = prepare(["merge", "--no-ff", "-m", `merge x\n\n${attribution}`, "topic"]);
    expect(prepared.args).toEqual(["merge", "--no-ff", "-m", "merge x", "topic", "-m", "Flight-Rules-Raw: r"]);
  });

  it("adds the trailer to the copy of a merge message file", () => {
    const original = join(root, "m.txt");
    writeFileSync(original, `merge x\n${attribution}\n`);
    const prepared = prepare(["merge", "-F", original, "topic"]);
    expect(readFileSync(prepared.args[2] as string, "utf8")).toBe("merge x\n\nFlight-Rules-Raw: r\n");
    prepared.cleanup();
  });

  it("gives a merge without a message no trailer", () => {
    const prepared = prepare(["merge", "--no-edit", "topic"]);
    expect(prepared.args).toEqual(["merge", "--no-edit", "topic"]);
    expect(prepared.note).toBeUndefined();
  });

  it("keeps a commit that reuses a message as it is", () => {
    expect(prepare(["commit", "--amend", "--no-edit"]).args).toEqual(["commit", "--amend", "--no-edit"]);
    expect(prepare(["commit", "-C", "HEAD"]).args).toEqual(["commit", "-C", "HEAD"]);
  });

  it("runs a subcommand that writes no message unchanged with a note", () => {
    const prepared = prepare(["status", "-m", "x"]);
    expect(prepared.args).toEqual(["status", "-m", "x"]);
    expect(prepared.note).toBe("flight-rules: `git status` writes no message; plain git is fine.");
  });

  it.each([[""], ["   "], ["a\nb"], ["a\r\nb"]])("rejects the reason %j", (reason) => {
    expect(() => new RawGitInvocation({ args: ["status"], reason, cwd: root })).toThrow();
  });

  it("records a trimmed reason", () => {
    const prepared = new RawGitInvocation({ args: ["commit", "-m", "x"], reason: "  why  ", cwd: root }).prepare();
    expect(prepared.args).toEqual(["commit", "-m", "x", "--trailer", "Flight-Rules-Raw: why"]);
  });

  describe("with a co-author", () => {
    const coAuthor = "Owner <owner@example.com>";
    const withCoAuthor = (args: string[]) => new RawGitInvocation({ args, reason: "r", cwd: root, coAuthor }).prepare();

    it("puts the co-author after the reason in a merge -m paragraph", () => {
      expect(withCoAuthor(["merge", "-m", "merge x", "topic"]).args).toEqual([
        "merge", "-m", "merge x", "topic", "-m", `Flight-Rules-Raw: r\nCo-authored-by: ${coAuthor}`,
      ]);
    });

    it("ends the copy of a merge -F file with both trailers and leaves the original alone", () => {
      const original = join(root, "m.txt");
      writeFileSync(original, `merge x\n${attribution}\n`);
      const prepared = withCoAuthor(["merge", "-F", original, "topic"]);
      expect(readFileSync(prepared.args[2] as string, "utf8")).toBe(
        `merge x\n\nFlight-Rules-Raw: r\nCo-authored-by: ${coAuthor}\n`,
      );
      expect(readFileSync(original, "utf8")).toBe(`merge x\n${attribution}\n`);
      prepared.cleanup();
    });

    it("adds both trailers to a commit", () => {
      expect(withCoAuthor(["commit", "-m", "x"]).args).toEqual([
        "commit", "-m", "x", "--trailer", "Flight-Rules-Raw: r", "--trailer", `Co-authored-by: ${coAuthor}`,
      ]);
    });

    it.each([[""], ["no email"], ["Name <bad>"], ["<a@b.c>"]])("refuses the malformed co-author %j", (malformed) => {
      expect(() => new RawGitInvocation({ args: ["commit", "-m", "x"], reason: "r", cwd: root, coAuthor: malformed })).toThrow();
    });
  });

  describe("which commands commit", () => {
    const commits = (args: string[]) => prepare(args).commits;
    const makesCommit = (args: string[]) => new RawGitInvocation({ args, reason: "r", cwd: root }).makesCommit();

    it.each([
      [["commit", "-m", "x"]],
      [["commit", "--amend", "--no-edit"]],
      [["merge", "-m", "x", "topic"]],
      [["merge", "--no-edit", "topic"]],
      [["revert", "--no-edit", "HEAD"]],
      [["cherry-pick", "abc"]],
      [["pull"]],
      [["rebase", "origin/main"]],
      [["am", "p.patch"]],
    ])("treats %j as committing", (args) => {
      expect(commits(args)).toBe(true);
      expect(makesCommit(args)).toBe(true);
    });

    it.each([[["status"]], [["log"]], [["diff"]], [["fetch"]]])("treats %j as read-only", (args) => {
      expect(commits(args)).toBe(false);
      expect(makesCommit(args)).toBe(false);
    });

    it("leaves the messages of revert, cherry-pick and pull alone, with no note", () => {
      for (const args of [["revert", "-m", "1", "HEAD"], ["cherry-pick", "-m", "1", "abc"], ["pull", "--no-edit"]]) {
        const prepared = prepare(args);
        expect(prepared.args).toEqual(args);
        expect(prepared.note).toBeUndefined();
      }
    });
  });
});
