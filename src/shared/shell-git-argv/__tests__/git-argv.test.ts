import { describe, expect, it } from "vitest";
import { GitArgv } from "../git-argv.js";
import { ShellCommandParser } from "../shell-command-parser.js";

const argvOf = (command: string, cwd: string | null = "/work"): GitArgv | undefined => {
  const [segment] = ShellCommandParser.parse(command, {});
  if (segment === undefined) throw new Error("no segment");
  return GitArgv.from(segment, cwd ?? undefined);
};

describe("GitArgv", () => {
  it("returns undefined for other programs", () => {
    expect(argvOf("echo git commit")).toBeUndefined();
    expect(argvOf("legit commit")).toBeUndefined();
  });

  it("skips assignments, a path prefix and global options to find the subcommand", () => {
    const argv = argvOf("A=1 /usr/bin/git -c user.name=x --no-pager commit -m msg");
    expect(argv?.subcommand).toBe("commit");
    expect(argv?.args).toEqual(["-m", "msg"]);
  });

  it("applies -C options cumulatively, with an absolute one resetting the base", () => {
    expect(argvOf("git -C a -C b commit")?.dir).toBe("/work/a/b");
    expect(argvOf("git -C a -C /abs -C c commit")?.dir).toBe("/abs/c");
    expect(argvOf("git commit")?.dir).toBe("/work");
  });

  it("leaves the directory unknown when it cannot be determined", () => {
    expect(argvOf("git -C a commit", null)?.dir).toBeUndefined();
    expect(argvOf("git -C /abs commit", null)?.dir).toBe("/abs");
    expect(argvOf("git -C $NOPE commit")?.dir).toBeUndefined();
  });

  it.each(["-F m.txt", "-Fm.txt", "--file m.txt", "--file=m.txt"])("reads the message file from %s", (form) => {
    expect(argvOf(`git -C sub commit ${form}`)?.messageFile()).toEqual({ path: "/work/sub/m.txt", resolved: true });
  });

  it("keeps an absolute message file as is", () => {
    expect(argvOf("git commit -F '/a b/m.txt'", null)?.messageFile()).toEqual({ path: "/a b/m.txt", resolved: true });
  });

  it("marks stdin, unresolved and unlocatable message files unresolved", () => {
    expect(argvOf("git commit -F -")?.messageFile()?.resolved).toBe(false);
    expect(argvOf("git commit -F $NOPE")?.messageFile()?.resolved).toBe(false);
    expect(argvOf("git commit -F m.txt", null)?.messageFile()?.resolved).toBe(false);
  });

  it("names no message file when none is given", () => {
    expect(argvOf("git commit -m x")?.messageFile()).toBeUndefined();
    expect(argvOf("git commit -F")?.messageFile()).toBeUndefined();
  });
});
