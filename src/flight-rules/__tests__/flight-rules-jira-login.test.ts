import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cloudId, saveFileLogin } from "../../atlassian-sign-in/renewal/__tests__/saved-jira-login.js";
import { createFlightRules } from "../flight-rules.js";

describe("createFlightRules and the saved Jira login", () => {
  let cwd: string;
  let env: Record<string, string>;

  beforeEach(async () => {
    cwd = mkdtempSync(join(tmpdir(), "fr-jira-login-"));
    mkdirSync(join(cwd, ".claude"));
    writeFileSync(
      join(cwd, ".claude", "flight-rules.local.md"),
      "---\ntracker: jira\njiraHost: acme.atlassian.net\njiraProject: PRJ\n---\n",
    );
    env = { FLIGHT_RULES_HOME: join(cwd, "home"), CLAUDE_CONFIG_DIR: join(cwd, "none") };
    await saveFileLogin(env["FLIGHT_RULES_HOME"] ?? "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(cwd, { recursive: true, force: true });
  });

  it("does not pick up the login unless asked to", () => {
    expect(() => createFlightRules({ cwd, env }).tracker()).toThrow(
      /^JIRA_TOKEN \(or JIRA_API_TOKEN \/ JIRA_API_KEY\) environment variable is required$/,
    );
  });

  it("sends the login's access token to Atlassian's gateway with jiraLogin on", async () => {
    const fake = vi.fn((url: string, request: RequestInit) => Promise.resolve(Response.json({ url, request })));
    vi.stubGlobal("fetch", fake);

    await createFlightRules({ cwd, env, jiraLogin: true }).tracker().ping();

    expect(fake).toHaveBeenCalledExactlyOnceWith(
      `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3/myself`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer access-1" }) }),
    );
  });
});
