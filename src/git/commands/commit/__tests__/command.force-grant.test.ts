import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommanderError } from "commander";
import type { GitExecutor } from "../../../git-executor/git-executor.js";
import { GitDirForceGrantStore } from "../../../force-grant/git-dir-force-grant-store.js";
import { createGitCommandRegistry } from "../../../../operations/__tests__/git-command-registry.js";
import { createGitCommand } from "../command.js";

const run = (args: string[]) =>
  createGitCommand(createGitCommandRegistry({} as GitExecutor), () => ({}) as GitExecutor).parseAsync(["force-grant", ...args], { from: "user" });

describe("git force-grant command", () => {
  let repo: string;
  let written: string[];

  beforeEach(() => {
    repo = realpathSync(mkdtempSync(join(tmpdir(), "force-grant-cli-")));
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    vi.spyOn(process, "cwd").mockReturnValue(repo);
    written = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(repo, { recursive: true, force: true });
  });

  it("grants for eight hours by default and prints the expiry", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z"), toFake: ["Date"] });
    await run([]);
    vi.useRealTimers();

    expect(JSON.parse(written.join(""))).toEqual({ expiresAt: "2026-01-01T08:00:00.000Z" });
  });

  it("grants for the hours given and revokes", async () => {
    await run(["--hours", "4"]);
    expect(new GitDirForceGrantStore({ cwd: repo }).isLive()).toBe(true);

    written.length = 0;
    await run(["--revoke"]);
    expect(JSON.parse(written.join(""))).toEqual({ revoked: true });
    expect(new GitDirForceGrantStore({ cwd: repo }).isLive()).toBe(false);
  });

  it("rejects hours beyond the 24 hour maximum without granting", async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    await expect(run(["--hours", "25"])).rejects.toThrow(CommanderError);
    expect(new GitDirForceGrantStore({ cwd: repo }).isLive()).toBe(false);
  });
});
