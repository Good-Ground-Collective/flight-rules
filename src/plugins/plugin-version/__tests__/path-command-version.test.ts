import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commandVersionTimeoutMs, PathCommandVersion } from "../path-command-version.js";

describe("PathCommandVersion", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "flight-rules-path-command-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  /** A `flight-rules` that runs `script` for `--version` and fails any other call. */
  const command = (script: string): void => {
    const path = join(root, "flight-rules");
    writeFileSync(path, `#!/bin/sh\n[ "$*" = "--version" ] || exit 64\n${script}\n`);
    chmodSync(path, 0o755);
  };
  const read = () => new PathCommandVersion({ cwd: root, env: { PATH: `${root}:/usr/bin:/bin` } }).read();

  it("reads the version the command prints", async () => {
    command("echo 3.67.0");

    await expect(read()).resolves.toBe("3.67.0");
  });

  it.each([
    ["is a development build", "echo 0.0.0-dev"],
    ["prints something else", "echo 'flight-rules 3.67.0'"],
    ["prints more than a version", "echo 3.67.0; echo warning"],
    ["fails", "echo 3.67.0; exit 1"],
  ])("gives no answer when the command %s", async (_title, script) => {
    command(script);

    await expect(read()).resolves.toBeUndefined();
  });

  it("gives no answer when there is no command on PATH", async () => {
    await expect(new PathCommandVersion({ cwd: root, env: { PATH: root } }).read()).resolves.toBeUndefined();
  });

  const running = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it.each([
    ["hangs", "echo $$ > pid; exec sleep 30"],
    ["ignores SIGTERM", "trap '' TERM; echo $$ > pid; exec sleep 30"],
    ["leaves its own child holding the output open", "sleep 30 & echo $! > pid; wait"],
    ["exits and leaves a child holding the output open", "sleep 30 & echo $! > pid; echo 3.67.0"],
  ])(
    "stops waiting and kills what it started when the command %s",
    async (_title, script) => {
      command(script);
      const started = Date.now();

      await expect(read()).resolves.toBeUndefined();

      expect(Date.now() - started).toBeLessThan(commandVersionTimeoutMs + 1500);
      expect(existsSync(join(root, "pid"))).toBe(true);
      await vi.waitFor(() => expect(running(Number(readFileSync(join(root, "pid"), "utf8")))).toBe(false));
    },
    10_000,
  );
});
