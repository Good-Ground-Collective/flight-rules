import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommanderError } from "commander";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitExecutor } from "../../../git-executor/git-executor.js";
import { createGitCommand } from "../command.js";
import { createGitCommandRegistry } from "../../../../operations/__tests__/git-command-registry.js";

const attribution = "Co-Authored-By: Claude <noreply@anthropic.com>";

const run = (args: string[]) =>
  createGitCommand(createGitCommandRegistry({} as GitExecutor), () => ({}) as GitExecutor).parseAsync(["raw", ...args], { from: "user" });

describe("git raw command against a real repo", () => {
  let repo: string;

  const git = (...args: string[]): string => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  const rawTempEntries = () => readdirSync(tmpdir()).filter((name) => name.startsWith("flight-rules-raw-"));

  beforeEach(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), "fr-git-raw-")));
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    git("config", "user.name", "t");
    git("config", "user.email", "t@t");
    git("config", "commit.gpgsign", "false");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(repo, { recursive: true, force: true });
  });

  it("commits -m values without attribution and records the reason trailer", async () => {
    await run(["--reason", "r", "--", "-C", repo, "commit", "-q", "--allow-empty", "-m", "x", "-m", attribution]);
    expect(git("log", "-1", "--format=%B")).toBe("x\n\nFlight-Rules-Raw: r");
  });

  it("commits from a sanitized copy of -F and leaves the original and no temp file behind", async () => {
    const message = join(repo, "msg.txt");
    const original = `feat: x\n\nbody\n\n${attribution}\n`;
    writeFileSync(message, original);
    const before = rawTempEntries();

    await run(["--reason", "r", "--", "-C", repo, "commit", "-q", "--allow-empty", "-F", "msg.txt"]);

    const logged = git("log", "-1", "--format=%B");
    expect(logged).not.toContain("Claude");
    expect(logged).toContain("Flight-Rules-Raw: r");
    expect(logged.startsWith("feat: x\n\nbody")).toBe(true);
    expect(readFileSync(message, "utf8")).toBe(original);
    expect(rawTempEntries()).toEqual(before);
    expect(existsSync(message)).toBe(true);
  });

  it("merges with a stripped message and the trailer", async () => {
    git("commit", "-q", "--allow-empty", "-m", "root");
    git("checkout", "-q", "-b", "topic");
    git("commit", "-q", "--allow-empty", "-m", "topic work");
    git("checkout", "-q", "main");
    git("commit", "-q", "--allow-empty", "-m", "main work");

    await run(["--reason", "r", "--", "-C", repo, "merge", "--no-ff", "-m", `merge topic\n\n${attribution}`, "topic"]);

    expect(git("log", "-1", "--format=%B")).toBe("merge topic\n\nFlight-Rules-Raw: r");
  });

  it("passes git's non-zero exit code through", async () => {
    const failure = await run(["--reason", "r", "--", "-C", repo, "rev-parse", "--verify", "nope"]).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(CommanderError);
    expect((failure as CommanderError).exitCode).not.toBe(0);
  });

  it("runs a subcommand that writes no message with a stderr note", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await run(["--reason", "r", "--", "-C", repo, "status", "--short"]);
    expect(stderr).toHaveBeenCalledWith("flight-rules: `git status` writes no message; plain git is fine.\n");
  });

  it("sends -h after -- to git, not to the command parser", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const failure = await run(["--reason", "r", "--", "-C", repo, "status", "-h"]).then(
      () => undefined,
      (error: unknown) => error,
    );
    if (failure !== undefined) {
      expect(failure).toBeInstanceOf(CommanderError);
      expect((failure as CommanderError).code).toBe("flight-rules.git-raw");
    }
  });

  it("commits a pathspec after -- with the trailer ahead of the separator", async () => {
    writeFileSync(join(repo, "f"), "1\n");
    git("add", "f");
    git("commit", "-q", "-m", "base");
    writeFileSync(join(repo, "f"), "2\n");

    await run(["--reason", "r", "--", "-C", repo, "commit", "-q", "-m", "x", "--", "f"]);

    expect(git("log", "-1", "--format=%B")).toBe("x\n\nFlight-Rules-Raw: r");
    expect(git("show", "--name-only", "--format=", "HEAD")).toBe("f");
  });

  it("sends --version after -- to git", async () => {
    await expect(run(["--reason", "r", "--", "--version"])).resolves.toBeDefined();
  });

  it.each([[""], ["a\nb"], ["   "]])("fails before running git for the reason %j", async (reason) => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const failure = await run(["--reason", reason, "--", "-C", repo, "commit", "--allow-empty", "-m", "x"]).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(CommanderError);
    expect(stderr).toHaveBeenCalled();
    expect(() => git("rev-parse", "--verify", "HEAD")).toThrow();
  });

  it("requires --reason", async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const failure = await run(["--", "status"]).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CommanderError);
    expect((failure as CommanderError).code).toBe("commander.missingMandatoryOptionValue");
  });
});
