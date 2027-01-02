import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FileJiraLoginStore } from "../../jira-login/file-jira-login-store.js";
import { renewedBody, send, startFakeSignInService, type FakeSignInService } from "./fake-sign-in-service.js";
import { signInWith } from "./saved-jira-login.js";

const from = (path: string): string => JSON.stringify(fileURLToPath(new URL(path, import.meta.url)));

describe("renewing the Jira login from several processes", () => {
  let bundles: string;
  let script: string;
  let home: string;
  let service: FakeSignInService;
  let store: FileJiraLoginStore;
  let children: ChildProcess[];

  beforeAll(async () => {
    bundles = mkdtempSync(join(tmpdir(), "fr-renewal-script-"));
    const entry = join(bundles, "asker.ts");
    script = join(bundles, "asker.mjs");
    writeFileSync(
      entry,
      `import { FileJiraLoginStore } from ${from("../../jira-login/file-jira-login-store.ts")};
import { SavedLoginJiraAccessTokenSource } from ${from("../saved-login-jira-access-token-source.ts")};
const store = new FileJiraLoginStore({ env: process.env, platform: "linux" });
process.stdout.write(await new SavedLoginJiraAccessTokenSource({ store }).accessToken());
`,
    );
    await build({
      entryPoints: [entry],
      outfile: script,
      bundle: true,
      platform: "node",
      format: "esm",
      logLevel: "silent",
    });
  });
  afterAll(() => {
    rmSync(bundles, { recursive: true, force: true });
  });

  beforeEach(async () => {
    home = mkdtempSync(join(tmpdir(), "fr-renewal-processes-"));
    service = await startFakeSignInService();
    store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" });
    await store.replace(signInWith(service.address, -1));
    children = [];
  });
  afterEach(async () => {
    for (const child of children) child.kill("SIGKILL");
    await service.close();
    rmSync(home, { recursive: true, force: true });
  });

  const ask = (): { child: ChildProcess; token: Promise<string> } => {
    const child = spawn(process.execPath, [script], { env: { FLIGHT_RULES_HOME: home, HOME: home } });
    children.push(child);
    const token = new Promise<string>((resolve) => {
      let stdout = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.on("close", () => resolve(stdout));
    });
    return { child, token };
  };

  it("sends the service one request and gives every process the new token", async () => {
    service.answer((response) => setTimeout(() => send(response, 200, renewedBody(2)), 1000));

    const tokens = await Promise.all(Array.from({ length: 6 }, () => ask().token));

    expect(tokens).toEqual(Array.from({ length: 6 }, () => "access-2"));
    expect(service.requests).toHaveLength(1);
    expect(await store.read()).toMatchObject({ generation: 2 });
  }, 20_000);

  it("renews after the process that held the lock was killed", async () => {
    service.answer(() => {
      service.answer((response) => send(response, 200, renewedBody(2)));
    });
    const holder = ask();
    await service.received(1);
    holder.child.kill("SIGKILL");
    await holder.token;
    const longAgo = new Date(Date.now() - 3_600_000);
    utimesSync(`${store.path()}.lock`, longAgo, longAgo);

    await expect(ask().token).resolves.toBe("access-2");
    expect(service.requests).toHaveLength(2);
    expect(await store.read()).toMatchObject({ generation: 2 });
  }, 30_000);
});
