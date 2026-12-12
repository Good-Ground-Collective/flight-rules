import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MissionMarkerStore } from "../../../mission-marker/mission-marker-store.js";

const binary = fileURLToPath(new URL("../../../../../bin/flight-rules.mjs", import.meta.url));

interface HookRun {
  exitCode: number | null;
  stdout: string;
  elapsedMs: number;
}

describe("hook mission-stop process", () => {
  let root: string;
  let server: Server;
  let sockets: Socket[];
  let port: number;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "flight-rules-hook-process-"));
    sockets = [];
    server = createServer((socket) => {
      sockets.push(socket);
      socket.on("error", () => undefined);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    port = typeof address === "object" && address !== null ? address.port : 0;
  });

  afterEach(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  });

  const isolatedEnvironment = (state: string, configPath: string): Record<string, string> => {
    const env = Object.fromEntries(
      Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
    );
    for (const key of Object.keys(env)) {
      if (key.startsWith("FLIGHT_RULES_") || key.startsWith("JIRA_") || key.startsWith("GITHUB_") || key.startsWith("GH_")) delete env[key];
    }
    return {
      ...env,
      HOME: root,
      XDG_STATE_HOME: state,
      FLIGHT_RULES_HOME: state,
      FLIGHT_RULES_CONFIG: configPath,
      JIRA_TOKEN: "test-token",
    };
  };

  const runHook = (deadlineMs: number): Promise<HookRun> => {
    const state = join(root, "state");
    const repositoryRoot = root;
    const configPath = join(root, "flight-rules.yml");
    writeFileSync(
      configPath,
      `---\ntracker: jira\njiraHost: 127.0.0.1:${port}\njiraEmail: dev@example.com\njiraProject: PRJ\n---\n`,
    );
    new MissionMarkerStore({ env: { XDG_STATE_HOME: state, FLIGHT_RULES_HOME: state } }).write({
      v: 1,
      harness: "claude-code",
      sessionId: "s1",
      scope: "epic",
      id: "PRJ-1",
      repositoryRoot,
      launchDir: repositoryRoot,
      startedAt: "2026-12-06T14:00:00Z",
      consecutiveBlocks: 0,
      lastFingerprint: null,
    });

    return new Promise<HookRun>((resolve, reject) => {
      const startedAt = Date.now();
      const child = spawn(process.execPath, [binary, "hook", "mission-stop", "--deadline-ms", String(deadlineMs)], {
        cwd: root,
        env: isolatedEnvironment(state, configPath),
        stdio: ["pipe", "pipe", "ignore"],
      });
      let stdout = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      const guard = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`hook was still running ${Date.now() - startedAt} ms after start; stdout: ${stdout}`));
      }, 15_000);
      child.on("error", reject);
      child.on("close", (exitCode) => {
        clearTimeout(guard);
        resolve({ exitCode, stdout, elapsedMs: Date.now() - startedAt });
      });
      child.stdin.end(JSON.stringify({ session_id: "s1", hook_event_name: "Stop" }));
    });
  };

  it("ends the process shortly after the deadline when a status call hangs, allowing the stop", async () => {
    const deadlineMs = 500;
    const run = await runHook(deadlineMs);
    expect(sockets.length).toBeGreaterThan(0);
    expect(run.stdout).toBe("");
    expect(run.exitCode).toBe(0);
    expect(run.elapsedMs).toBeGreaterThanOrEqual(deadlineMs);
    expect(run.elapsedMs).toBeLessThan(deadlineMs + 4_000);
  }, 20_000);
});
