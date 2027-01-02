import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeSecurity } from "../../../../keychain/__tests__/fake-security.js";
import { FileJiraLoginStore } from "../../../../jira-login/file-jira-login-store.js";
import { renewedBody, send, startFakeSignInService, type FakeSignInService } from "../../../../renewal/__tests__/fake-sign-in-service.js";
import { cloudId, saveFileLogin, signInWith, verifier } from "../../../../renewal/__tests__/saved-jira-login.js";
import { createAuthCommand } from "../../command.js";

const myself = `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3/myself`;
const realFetch = globalThis.fetch;

let home: string;
let service: FakeSignInService;
let toJira: { url: string; authorization: string | null }[];
let jira: (signal: AbortSignal) => Promise<Response>;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "auth-status-"));
  service = await startFakeSignInService();
  toJira = [];
  jira = () => Promise.resolve(Response.json({ displayName: "Ada", emailAddress: "ada@example.invalid" }));
  vi.stubGlobal("fetch", (url: string, request: RequestInit) => {
    if (url.startsWith("http://127.0.0.1")) return realFetch(url, request);
    toJira.push({ url, authorization: new Headers(request.headers).get("authorization") });
    return jira(request.signal ?? new AbortController().signal);
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await service.close();
  rmSync(home, { recursive: true, force: true });
});

interface Run {
  env?: Record<string, string>;
  configured?: Record<string, unknown>;
  keychain?: string;
}

async function status({ env = {}, configured = { jiraHost: "acme.atlassian.net" }, keychain }: Run = {}) {
  const output = new PassThrough();
  const errorOutput = new PassThrough();
  let result = "";
  let shown = "";
  output.on("data", (chunk) => (result += String(chunk)));
  errorOutput.on("data", (chunk) => (shown += String(chunk)));

  const command = createAuthCommand({
    env: { FLIGHT_RULES_HOME: home, ...env },
    ...(keychain === undefined ? { platform: "linux" } : { platform: "darwin", securityPath: keychain }),
    requestTimeoutMs: 200,
    output,
    errorOutput,
    configuredValues: () => configured,
  });
  const error = await command.parseAsync(["status"], { from: "user" }).then(
    () => undefined,
    (failure: Error) => failure,
  );
  return { error, result, shown };
}

const save = (signIn: Parameters<typeof saveFileLogin>[1] = {}) =>
  saveFileLogin(home, { service: service.address, ...signIn });

const edit = (change: Record<string, unknown>): void => {
  const file = join(home, "auth", "jira.json");
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), ...change }));
};

const shownAbout = (person: string, renewedAt = "2026-12-01T00:00:00Z") =>
  [
    `Person: ${person}`,
    "Sites: acme.atlassian.net",
    "Confluence: approved",
    "Secret: kept in the login file, which only you can read",
    `Last renewed: ${renewedAt}`,
    "",
  ].join("\n");

describe("auth status", () => {
  it("shows the person, the sites, where the secret is and the last renewal, and no secret", async () => {
    await save();

    const run = await status();

    expect(run).toEqual({ error: undefined, result: shownAbout("Ada <ada@example.invalid>"), shown: "" });
    expect(toJira).toEqual([{ url: myself, authorization: "Bearer access-1" }]);
    for (const secret of ["access-1", "sealed-1", verifier]) expect(run.result).not.toContain(secret);
  });

  it("says when the secret is in the keychain", async () => {
    const security = installFakeSecurity(home);
    const store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "darwin", securityPath: security.path });
    await store.replace(signInWith(service.address, 60));

    const run = await status({ keychain: security.path });

    expect(run.result).toContain("Secret: kept in the keychain\n");
    expect(run.result).not.toContain(verifier);
  });

  it("drops control characters from what Atlassian wrote", async () => {
    await save({ host: "acme\u001b[2J.atlassian.net" });
    jira = () => Promise.resolve(Response.json({ displayName: "A\u001b]0;x\u0007d\u202ea\nSites: none" }));

    const run = await status({ configured: { jiraHost: "other.atlassian.net" } });

    expect(run.result).toContain("Person: A]0;xdaSites: none\nSites: acme[2J.atlassian.net\n");
    expect(run.shown).toContain("it covers acme[2J.atlassian.net.");
    for (const control of ["\u001b", "\u0007", "\u202e"]) expect(run.result + run.shown).not.toContain(control);
  });

  it("shows the renewal time as it is after renewing to ask for the person", async () => {
    await save({ minutesLeft: -1 });

    const run = await status();

    expect(run.error).toBeUndefined();
    expect(run.result).not.toContain("2026-12-01");
    expect(run.result).toMatch(/Last renewed: \d{4}-/);
    expect(toJira).toEqual([{ url: myself, authorization: "Bearer access-2" }]);
  });

  it.each([
    { failure: "cannot be connected to", reason: "Jira could not be reached.", answer: () => Promise.reject(new TypeError("fetch failed")) },
    {
      failure: "breaks off its answer",
      reason: "Jira could not be reached.",
      answer: () =>
        Promise.resolve(new Response(new ReadableStream({ start: (body) => body.error(new TypeError("terminated")) }))),
    },
    {
      failure: "answers with an error",
      reason: "Jira answered with status 503.",
      answer: () => Promise.resolve(Response.json({ errorMessages: ["echo access-1"] }, { status: 503 })),
    },
    {
      failure: "does not answer in time",
      reason: "Jira did not answer in time.",
      answer: (signal: AbortSignal) =>
        new Promise<Response>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    },
    {
      failure: "answers with something else",
      reason: "Jira's answer did not name anyone.",
      answer: () => Promise.resolve(new Response("<html>")),
    },
  ])("shows the rest and says why there is no name when Jira $failure", async ({ reason, answer }) => {
    await save();
    jira = answer;

    const run = await status();

    expect(run).toEqual({ error: undefined, result: shownAbout(`unknown (${reason})`), shown: "" });
  });

  it("fails with an error that is not a lost connection", async () => {
    await save();
    const fault = new TypeError("x is not a function");
    jira = () => Promise.reject(fault);

    const run = await status();

    expect(run.error).toBe(fault);
    expect(run.result + run.shown).not.toContain("Jira could not be reached.");
  });

  it("shows the rest when another sign-in replaces the login during its renewal", async () => {
    await save({ minutesLeft: -1 });
    service.answer((response) => void save({ minutesLeft: -1 }).then(() => send(response, 200, renewedBody(2))));

    const run = await status();

    expect(run.error).toBeUndefined();
    expect(run.result).toContain("Person: unknown (The Jira login changed while it was being renewed. Try again.)");
    expect(toJira).toEqual([]);
  });

  it("shows the rest when the sign-in service cannot renew an expired login", async () => {
    await save({ minutesLeft: -1 });
    service.answer((response) => send(response, 503, {}));

    const run = await status();

    expect(run.error).toBeUndefined();
    expect(run.result).toContain("Person: unknown (The Jira sign-in service could not renew the login.");
    expect(toJira).toEqual([]);
  });

  it("fails when nobody is signed in", async () => {
    const run = await status();

    expect(run.error).toMatchObject({ name: "NoSavedJiraLoginError" });
    expect(run.result).toBe("");
    expect(toJira).toEqual([]);
  });

  it("shows a login already refused, does not ask Jira, and fails", async () => {
    await save();
    edit({ refusedAt: "2026-12-02T00:00:00Z" });

    const run = await status();

    expect(run.error).toMatchObject({ name: "EndedJiraLoginError" });
    expect(run.result).toBe(shownAbout("unknown"));
    expect(toJira).toEqual([]);
  });

  it("fails for a login refused on renewal", async () => {
    await save({ minutesLeft: -1 });
    service.answer((response) => send(response, 401, {}));

    const run = await status();

    expect(run.error).toMatchObject({ name: "EndedJiraLoginError" });
    expect(run.result).toBe(shownAbout("unknown"));
  });

  it("fails for a login refused after Jira would not take its token", async () => {
    await save();
    jira = () => Promise.resolve(Response.json({}, { status: 401 }));
    service.answer((response) => send(response, 401, {}));

    const run = await status();

    expect(run.error).toMatchObject({ name: "EndedJiraLoginError" });
    expect(run.result).toBe(shownAbout("unknown"));
  });

  it("shows what it can and fails when the keychain has lost the secret a renewal needs", async () => {
    const security = installFakeSecurity(home);
    const store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "darwin", securityPath: security.path });
    const saved = await store.replace(signInWith(service.address, -1));
    rmSync(join(home, `entry-${saved.id}`));

    const run = await status({ keychain: security.path });

    expect(run.error).toMatchObject({ name: "MissingJiraVerifierError" });
    expect(run.result).toContain("Person: unknown\n");
  });

  it.each(["JIRA_TOKEN", "JIRA_API_KEY", "JIRA_OAUTH_TOKEN", "JIRA_OAUTH_TOKEN_FILE"])(
    "says that %s is used instead of the login",
    async (variable) => {
      await save({ host: "other.atlassian.net" });

      const run = await status({ env: { [variable]: "set-value" } });

      expect(run.error).toBeUndefined();
      expect(run.shown).toBe(`${variable} is set, so commands use it instead of a saved login.\n`);
    },
  );

  it.each([
    { state: "nobody is signed in", error: "NoSavedJiraLoginError", refused: false },
    { state: "the login was refused", error: "EndedJiraLoginError", refused: true },
  ])("still says a variable is used when $state", async ({ error, refused }) => {
    if (refused) {
      await save();
      edit({ refusedAt: "2026-12-02T00:00:00Z" });
    }

    const run = await status({ env: { JIRA_TOKEN: "set-value" } });

    expect(run.error).toMatchObject({ name: error });
    expect(run.shown).toContain("JIRA_TOKEN is set");
    expect(run.result + run.shown).not.toContain("set-value");
  });

  it("says, as commands do, that the login does not cover the configured site", async () => {
    await save({ host: "other.atlassian.net" });

    const run = await status();

    expect(run.error).toBeUndefined();
    expect(run.shown).toContain("does not cover the configured site acme.atlassian.net; it covers other.atlassian.net.");
  });

  it("says, as commands do, that no site is configured", async () => {
    await save();

    const run = await status({ configured: {} });

    expect(run.shown).toBe("JIRA_HOST environment variable or jiraHost config is required\n");
  });

  it("does not count a scope that commands cannot use as Confluence approval", async () => {
    await save({ scope: "read:jira-work read:confluence-content.all" });

    const run = await status();

    expect(run.result).toContain("Confluence: not approved\n");
  });
});
