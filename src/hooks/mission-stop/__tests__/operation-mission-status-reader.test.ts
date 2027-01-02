import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperationMissionStatusReader } from "../operation-mission-status-reader.js";
import { installFakeGh } from "../../../github-login/__tests__/fake-gh.js";

describe("OperationMissionStatusReader", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), "fr-status-reader-"));
    mkdirSync(join(cwd, ".claude"));
    writeFileSync(join(cwd, ".claude", "flight-rules.local.md"), "---\ntracker: github\nrepo: acme/proj\n---\n");
    vi.stubEnv("HOME", cwd);
    vi.stubEnv("CLAUDE_CONFIG_DIR", join(cwd, "no-user-settings"));
    for (const name of ["GITHUB_TOKEN", "GH_TOKEN", "FLIGHT_RULES_GH_LOGIN", "FLIGHT_RULES_CONFIG", "FLIGHT_RULES_GITHUB_APP_TOKEN", "FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"]) {
      vi.stubEnv(name, undefined);
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    rmSync(cwd, { recursive: true, force: true });
  });

  it("reads the tracker with the gh login", async () => {
    const gh = installFakeGh(cwd);
    vi.stubEnv("PATH", gh.path);
    const sent: Array<string | null> = [];
    vi.stubGlobal("fetch", (_url: string, init: { headers: Record<string, string> }) => {
      sent.push(new Headers(init.headers).get("authorization"));
      const subIssues = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] };
      return Promise.resolve(
        new Response(JSON.stringify({ data: { repository: { issue: { title: "e", state: "OPEN", subIssues } } } }), {
          headers: { "content-type": "application/json" },
        }),
      );
    });

    await new OperationMissionStatusReader().read("epic", "1", cwd);

    expect(sent).toEqual(["token gho_fake_1"]);
  });
});
