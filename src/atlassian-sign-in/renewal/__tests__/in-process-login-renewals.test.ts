import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MissionMarkerStore } from "../../../hooks/mission-marker/mission-marker-store.js";
import { FileJiraLoginStore } from "../../jira-login/file-jira-login-store.js";
import { InProcessLoginRenewals } from "../in-process-login-renewals.js";
import { renewedBody, send, startFakeSignInService, type FakeSignInService } from "./fake-sign-in-service.js";
import { signInWith } from "./saved-jira-login.js";

const slowMs = 1500;

const from = (path: string): string => JSON.stringify(fileURLToPath(new URL(path, import.meta.url)));

/** Starts a renewal with the real store and source, in whatever program includes it. */
const startRenewal = `
import { FileJiraLoginStore } from ${from("../../jira-login/file-jira-login-store.ts")};
import { SavedLoginJiraAccessTokenSource } from ${from("../saved-login-jira-access-token-source.ts")};
const source = new SavedLoginJiraAccessTokenSource({
  store: new FileJiraLoginStore({ env: process.env, platform: "linux" }),
});
export const startRenewal = () => source.accessToken();
`;

/** The real hook command with a stop hook whose status starts a renewal. */
const stopHookProgram = `
import { createHookCommand } from ${from("../../../hooks/commands/hook/command.ts")};
import { MissionStopHook } from ${from("../../../hooks/mission-stop/mission-stop-hook.ts")};
import { startRenewal } from "start-renewal";
const status = async () => {
  const renewal = startRenewal();
  if (process.env.STATUS_FAILS === "yes") {
    await new Promise((resolve) => setTimeout(resolve, 300));
    throw new Error("status failed");
  }
  await renewal;
  return new Promise(() => {});
};
const command = createHookCommand(undefined, undefined, undefined, undefined, (deadlineMs) => new MissionStopHook({ status, deadlineMs }));
await command.parseAsync(["mission-stop", "--deadline-ms", "300"], { from: "user" });
`;

/** Stands in for the command line in the real entry point: a command that fails with a renewal underway. */
const failingCli = `
import { startRenewal } from "start-renewal";
export const run = async () => {
  void startRenewal();
  await new Promise((resolve) => setTimeout(resolve, 300));
  throw new Error("command failed");
};
`;

const virtual = (modules: { filter: RegExp; contents: string }[]): Plugin => ({
  name: "virtual-modules",
  setup(bundle) {
    for (const [index, { filter, contents }] of modules.entries()) {
      const namespace = `virtual-${index}`;
      bundle.onResolve({ filter }, () => ({ path: namespace, namespace }));
      bundle.onLoad({ filter: /.*/, namespace }, () => ({
        contents,
        loader: "ts",
        resolveDir: fileURLToPath(new URL("..", import.meta.url)),
      }));
    }
  },
});

describe("InProcessLoginRenewals", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("finishes at once when no renewal is underway", async () => {
    await expect(new InProcessLoginRenewals().finish()).resolves.toBeUndefined();
  });

  it.each([
    { ending: "succeeds", renewal: () => Promise.resolve("done") },
    { ending: "fails", renewal: () => Promise.reject(new Error("no")) },
  ])("waits no longer for a renewal that $ending", async ({ renewal }) => {
    const renewals = new InProcessLoginRenewals();

    await renewals.track(renewal()).catch(() => undefined);

    await expect(renewals.finish()).resolves.toBeUndefined();
  });

  it("gives up on a renewal after 8 seconds", async () => {
    vi.useFakeTimers();
    const renewals = new InProcessLoginRenewals();
    let finished = false;
    void renewals.track(new Promise(() => undefined));

    void renewals.finish().then(() => {
      finished = true;
    });
    await vi.advanceTimersByTimeAsync(7999);
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(finished).toBe(true);
  });

  describe("in a bundled program about to exit", () => {
    let bundles: string;
    let home: string;
    let service: FakeSignInService;
    let store: FileJiraLoginStore;

    beforeAll(async () => {
      bundles = mkdtempSync(join(tmpdir(), "fr-renewal-exit-script-"));
      const entry = join(bundles, "stop-hook.ts");
      writeFileSync(entry, stopHookProgram);
      const renewalModule = { filter: /^start-renewal$/, contents: startRenewal };
      const shared = {
        bundle: true,
        platform: "node" as const,
        format: "esm" as const,
        logLevel: "silent" as const,
        define: { _appVersion: '"0.0.0"' },
        banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
      };

      await build({ ...shared, entryPoints: [entry], outfile: join(bundles, "stop-hook.mjs"), plugins: [virtual([renewalModule])] });
      await build({
        ...shared,
        entryPoints: [fileURLToPath(new URL("../../../main.ts", import.meta.url))],
        outfile: join(bundles, "main.mjs"),
        plugins: [virtual([renewalModule, { filter: /\/cli\/cli\.js$/, contents: failingCli }])],
      });
    });
    afterAll(() => {
      rmSync(bundles, { recursive: true, force: true });
    });

    beforeEach(async () => {
      home = mkdtempSync(join(tmpdir(), "fr-renewal-exit-"));
      service = await startFakeSignInService();
      service.answer((response) => setTimeout(() => send(response, 200, renewedBody(2)), slowMs));
      store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" });
      await store.replace(signInWith(service.address, -1));
      new MissionMarkerStore({ env: { XDG_STATE_HOME: home, FLIGHT_RULES_HOME: home } }).write({
        v: 1,
        harness: "claude-code",
        sessionId: "s1",
        scope: "epic",
        id: "PRJ-1",
        repositoryRoot: home,
        launchDir: home,
        startedAt: "2026-12-06T14:00:00Z",
        consecutiveBlocks: 0,
        lastFingerprint: null,
      });
    });
    afterEach(async () => {
      await service.close();
      rmSync(home, { recursive: true, force: true });
    });

    const runProgram = (
      name: string,
      env: Record<string, string> = {},
    ): Promise<{ exitCode: number | null; stdout: string; stderr: string }> =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [join(bundles, name)], {
          cwd: home,
          env: { PATH: process.env.PATH ?? "", HOME: home, XDG_STATE_HOME: home, FLIGHT_RULES_HOME: home, ...env },
          timeout: 15_000,
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (chunk: Buffer) => {
          stdout += chunk.toString();
        });
        child.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString();
        });
        child.on("error", reject);
        child.on("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
        child.stdin.end(JSON.stringify({ session_id: "s1", hook_event_name: "Stop" }));
      });

    it.each([
      { when: "its status call passes the deadline", env: {} },
      { when: "its status call fails", env: { STATUS_FAILS: "yes" } },
    ])("has the Stop hook save a slow renewal when $when", async ({ env }) => {
      const run = await runProgram("stop-hook.mjs", env);

      expect(run).toEqual({ exitCode: 0, stdout: "", stderr: "" });
      expect(service.requests).toHaveLength(1);
      expect(await store.read()).toMatchObject({ generation: 2, login: "sealed-2" });
    }, 20_000);

    it("has the command line save a slow renewal when a command fails", async () => {
      const run = await runProgram("main.mjs");

      expect(run).toEqual({ exitCode: 1, stdout: "", stderr: "command failed\n" });
      expect(await store.read()).toMatchObject({ generation: 2, login: "sealed-2" });
    }, 20_000);
  });
});
