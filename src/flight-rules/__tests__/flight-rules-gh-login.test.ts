import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFlightRules, type FlightRules } from "../flight-rules.js";
import { installFakeGh, type FakeGh } from "../../github-login/__tests__/fake-gh.js";
import { MissingAppSlugError } from "../../github-app/github-app-errors.js";

describe("the GitHub tracker sign-in", () => {
  let cwd: string;
  let gh: FakeGh;
  let sent: Array<string | null>;
  let rejections: number;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), "fr-sign-in-"));
    mkdirSync(join(cwd, ".claude"));
    writeFileSync(join(cwd, ".claude", "flight-rules.local.md"), "---\ntracker: github\nrepo: acme/proj\n---\n");
    gh = installFakeGh(cwd);
    sent = [];
    rejections = 0;
    vi.stubGlobal("fetch", (_url: string, init: { headers: Record<string, string> }) => {
      sent.push(new Headers(init.headers).get("authorization"));
      const refused = rejections > 0;
      rejections -= 1;
      return Promise.resolve(
        new Response(JSON.stringify(refused ? { message: "Bad credentials" } : { state: "open", labels: [] }), {
          status: refused ? 401 : 200,
          headers: { "content-type": "application/json" },
        }),
      );
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(cwd, { recursive: true, force: true });
  });

  const core = (env: Record<string, string> = {}, ghLogin = true): FlightRules =>
    createFlightRules({
      cwd,
      env: { PATH: gh.path, HOME: cwd, CLAUDE_CONFIG_DIR: join(cwd, "no-user-settings"), ...env },
      ghLogin,
    });

  const appEnv = { FLIGHT_RULES_GITHUB_APP_TOKEN: "ghs_app", FLIGHT_RULES_GITHUB_APP_SLUG: "acme-bot" };

  it("signs with the gh login, asking gh only at the first request and once for the instance", async () => {
    const flightRules = core();
    const first = flightRules.tracker();
    const second = flightRules.tracker();
    expect(gh.calls()).toEqual([]);

    await first.getTicketStatus("1");
    await second.getTicketStatus("1");

    expect(sent).toEqual(["token gho_fake_1", "token gho_fake_1"]);
    expect(gh.calls()).toHaveLength(1);
  });

  it("asks gh again after a 401", async () => {
    rejections = 1;

    await core().tracker().getTicketStatus("1");

    expect(sent).toEqual(["token gho_fake_1", "token gho_fake_2"]);
  });

  it.each([
    ["the app before GITHUB_TOKEN", { ...appEnv, GITHUB_TOKEN: "made-up" }, "token ghs_app"],
    ["GITHUB_TOKEN before the gh login", { GITHUB_TOKEN: "made-up" }, "token made-up"],
  ])("uses %s", async (_, env, authorization) => {
    await core(env).tracker().getTicketStatus("1");

    expect(sent).toEqual([authorization]);
    expect(gh.calls()).toEqual([]);
  });

  it("keeps a partly configured app an error", () => {
    const flightRules = core({ FLIGHT_RULES_GITHUB_APP_TOKEN: "ghs_app" });

    expect(() => flightRules.tracker()).toThrow(MissingAppSlugError);
    expect(gh.calls()).toEqual([]);
  });

  it.each([
    ["GH_TOKEN is a placeholder", { GH_TOKEN: "no-github-access" }, "GH_TOKEN is set"],
    ["GITHUB_TOKEN is blank", { GITHUB_TOKEN: "" }, "GITHUB_TOKEN is set but blank"],
  ])("sends nothing and does not ask gh when %s", async (_, env, reason) => {
    await expect(core(env).tracker().getTicketStatus("1")).rejects.toThrow(reason);

    expect(sent).toEqual([]);
    expect(gh.calls()).toEqual([]);
  });

  it("does not give the login to a program that has not asked for it", () => {
    const flightRules = createFlightRules({ cwd, env: { PATH: gh.path, CLAUDE_CONFIG_DIR: join(cwd, "none") } });

    expect(() => flightRules.tracker()).toThrow("GITHUB_TOKEN environment variable is required");
    expect(gh.calls()).toEqual([]);
  });
});
