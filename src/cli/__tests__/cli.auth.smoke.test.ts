import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const binary = fileURLToPath(new URL("../../../bin/flight-rules.mjs", import.meta.url));

describe("the built command line's sign-in", () => {
  it("exits with an error once the browser reports a refusal, with no config at all", async () => {
    const home = mkdtempSync(join(tmpdir(), "flight-rules-auth-"));
    const child = spawn(process.execPath, [binary, "auth", "login", "jira", "--no-browser"], {
      cwd: home,
      env: { HOME: home, FLIGHT_RULES_HOME: join(home, ".flight-rules") },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let shown = "";
    child.stderr.on("data", (chunk) => (shown += String(chunk)));
    const exited = new Promise<number | null>((resolve) => child.on("exit", resolve));

    try {
      await expect.poll(() => shown, { timeout: 10_000 }).toContain("Nothing was opened");
      const start = new URL(/https:\S+\/start\?\S+/.exec(shown)?.[0] ?? "");
      const query = new URLSearchParams({ error: "access_denied", state: start.searchParams.get("state") ?? "" });
      await (await fetch(`http://127.0.0.1:${start.searchParams.get("port")}/callback?${query.toString()}`)).text();

      expect(await exited).toBe(1);
      expect(shown).toContain("The sign-in was not approved in the browser.");
      expect(existsSync(join(home, ".flight-rules", "auth", "jira.json"))).toBe(false);
    } finally {
      child.kill();
      rmSync(home, { recursive: true, force: true });
    }
  });
});
