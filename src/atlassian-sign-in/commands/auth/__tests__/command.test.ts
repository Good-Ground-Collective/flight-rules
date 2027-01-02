import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  acme,
  beta,
  redirectedTo,
  secretAccessToken,
  secretLogin,
  startFakeSignInService,
  type FakeSignInService,
} from "../../../browser-sign-in/__tests__/fake-sign-in-service.js";
import { installFakeSecretTool } from "../../../keychain/__tests__/fake-secret-tool.js";
import { createAuthCommand } from "../command.js";

let directory: string;
let service: FakeSignInService;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "auth-command-"));
  service = await startFakeSignInService();
});

afterEach(async () => {
  await service.close();
  rmSync(directory, { recursive: true, force: true });
});

interface Run {
  args?: string[];
  env?: Record<string, string>;
  configured?: Record<string, unknown>;
  terminal?: boolean;
}

const run = ({ args = [], env = {}, configured = {}, terminal = false }: Run = {}) => {
  const input = Object.assign(new PassThrough(), { isTTY: terminal });
  const output = new PassThrough();
  const errorOutput = new PassThrough();
  let result = "";
  let shown = "";
  output.on("data", (chunk) => (result += String(chunk)));
  errorOutput.on("data", (chunk) => (shown += String(chunk)));

  const command = createAuthCommand({
    env: { FLIGHT_RULES_HOME: directory, ...env },
    platform: "linux",
    serviceUrl: service.serviceUrl,
    sitesUrl: service.sitesUrl,
    input,
    output,
    errorOutput,
    configuredValues: () => configured,
  });
  const done = command.parseAsync(["login", "jira", ...args], { from: "user" }).then(
    () => undefined,
    (error: Error) => error,
  );

  const seen = async (text: string): Promise<void> => {
    await expect.poll(() => shown).toContain(text);
  };
  const address = async (): Promise<string> => {
    await seen("/start?");
    return /http:\/\/127\.0\.0\.1:\d+\/flight-rules\/start\?\S+/.exec(shown)?.[0] ?? "";
  };
  const approve = async (): Promise<void> => {
    await (await fetch(await address())).text();
  };

  return { input, done, seen, address, approve, result: () => result, shown: () => shown };
};

const loginFile = (): string => join(directory, "auth", "jira.json");
const savedHosts = (): string[] =>
  (JSON.parse(readFileSync(loginFile(), "utf8")) as { sites: { host: string }[] }).sites.map((site) => site.host);

describe("auth login jira", () => {
  it("signs in, names the site and the products, and says how to configure the site", async () => {
    const signIn = run();
    await signIn.approve();

    expect(await signIn.done).toBeUndefined();
    expect(signIn.result()).toBe(
      "Signed in for Jira and Confluence on acme.atlassian.net. The login's secret is kept in the login file, which only you can read.\n",
    );
    expect(signIn.shown()).toContain("flight-rules config set jiraHost acme.atlassian.net");
    for (const secret of [secretAccessToken, secretLogin, "ticket="]) {
      expect(signIn.shown() + signIn.result()).not.toContain(secret);
    }
  });

  it.each([
    { title: "in the keychain when it keeps it", locked: false, place: "in the keychain" },
    { title: "in the login file when the keychain is locked", locked: true, place: "in the login file, which only you can read" },
  ])("says the secret is $title", async ({ locked, place }) => {
    const fake = installFakeSecretTool(directory);
    if (locked) fake.lock();
    const signIn = run({ env: { PATH: fake.directory, DBUS_SESSION_BUS_ADDRESS: "unix:path=/nowhere" } });
    await signIn.approve();

    expect(await signIn.done).toBeUndefined();
    expect(signIn.result()).toContain(`The login's secret is kept ${place}.\n`);
  });

  it("does not claim Confluence for a site without it", async () => {
    service.behaviour.resources = [beta];
    const signIn = run({ configured: { jiraHost: "BETA.atlassian.net" } });
    await signIn.approve();

    await signIn.done;
    expect(signIn.result()).toContain("Signed in for Jira on beta.atlassian.net; Confluence was not approved for it.");
    expect(signIn.shown()).not.toContain("config set");
    expect(signIn.shown()).not.toContain("will not work");
  });

  it.each([
    ["--site", { args: ["--site", "https://Beta.atlassian.net/"] }],
    ["the configured host", { configured: { jiraHost: "beta.atlassian.net" } }],
    ["JIRA_HOST over the configured host", { env: { JIRA_HOST: "beta.atlassian.net" }, configured: { jiraHost: "acme.atlassian.net" } }],
    ["--site over the configured host", { args: ["--site", "beta.atlassian.net"], configured: { jiraHost: "acme.atlassian.net" } }],
  ])("lets %s decide between several sites", async (_decider, options) => {
    service.behaviour.resources = [...acme, beta];
    const signIn = run(options);
    await signIn.approve();

    expect(await signIn.done).toBeUndefined();
    expect(savedHosts()).toEqual(["beta.atlassian.net", "acme.atlassian.net"]);
    expect(signIn.result()).toContain("on beta.atlassian.net");
  });

  it("asks which of several sites, again until it gets one of them", async () => {
    service.behaviour.resources = [...acme, beta];
    const signIn = run({ terminal: true });
    await signIn.approve();

    await signIn.seen("Which site?");
    signIn.input.write("7\r");
    await expect.poll(() => signIn.shown().split("Which site?").length).toBe(3);
    signIn.input.write("2\r");

    expect(await signIn.done).toBeUndefined();
    expect(savedHosts()).toEqual(["beta.atlassian.net", "acme.atlassian.net"]);
  });

  it("saves nothing when the person ends the question with Ctrl-C", async () => {
    service.behaviour.resources = [...acme, beta];
    const signIn = run({ terminal: true });
    await signIn.approve();

    await signIn.seen("Which site?");
    signIn.input.write("\u0003");

    expect(await signIn.done).toMatchObject({ name: "SignInCancelledError" });
    expect(existsSync(loginFile())).toBe(false);
  });

  it("lists several sites and fails without a terminal, saying when the configured host is not one", async () => {
    service.behaviour.resources = [...acme, beta];
    const signIn = run({ configured: { jiraHost: "gone.atlassian.net" } });
    await signIn.approve();

    expect(await signIn.done).toMatchObject({
      name: "UndecidedSiteError",
      message: expect.stringContaining("acme.atlassian.net, beta.atlassian.net"),
    });
    expect(signIn.shown()).toContain("gone.atlassian.net (JIRA_HOST or jiraHost) was not approved");
    expect(existsSync(loginFile())).toBe(false);
  });

  it("refuses a --site that was not approved and lists those that were", async () => {
    const signIn = run({ args: ["--site", "gone.atlassian.net"] });
    await signIn.approve();

    expect(await signIn.done).toMatchObject({
      name: "UnapprovedSiteError",
      message: expect.stringContaining("acme.atlassian.net"),
    });
    expect(existsSync(loginFile())).toBe(false);
  });

  it("takes the address pasted into a terminal, after one that is not the answer", async () => {
    service.behaviour.ticket = "t".repeat(3000);
    const signIn = run({ args: ["--no-browser"], terminal: true });
    const callback = await redirectedTo(await signIn.address());

    await signIn.seen("paste that page's address");
    signIn.input.write("http://127.0.0.1:1/callback?state=wrong&ticket=x\r");
    await signIn.seen("That address was not used");
    signIn.input.write(`${callback}\r`);

    expect(await signIn.done).toBeUndefined();
    expect(signIn.shown()).toContain("Nothing was opened here");
    expect(signIn.shown()).not.toContain("ttttt");
    expect(service.tokenRequests()).toHaveLength(1);
  });

  it("is cancelled by Ctrl-C while it waits", async () => {
    const signIn = run({ terminal: true });

    await signIn.seen("paste that page's address");
    signIn.input.write("\u0003");

    expect(await signIn.done).toMatchObject({ name: "SignInCancelledError" });
  });

  it.each([
    { title: "opens the browser at the printed address", env: {}, args: [], opens: true },
    { title: "opens nothing with --no-browser", env: {}, args: ["--no-browser"], opens: false },
    { title: "opens nothing over SSH", env: { SSH_CONNECTION: "a 1 b 22" }, args: [], opens: false },
  ])("$title", async ({ env, args, opens }) => {
    const browser = join(directory, "xdg-open");
    writeFileSync(browser, `#!${process.execPath}\nrequire("node:fs").writeFileSync(__filename + ".opened", process.argv[2]);\n`);
    chmodSync(browser, 0o755);

    const signIn = run({ args, env: { PATH: directory, DISPLAY: ":0", ...env } });
    const address = await signIn.address();
    await signIn.seen(opens ? "Opening the browser" : "Nothing was opened");

    if (opens) await expect.poll(() => existsSync(`${browser}.opened`) && readFileSync(`${browser}.opened`, "utf8")).toBe(address);
    else expect(signIn.shown()).not.toContain("Opening the browser");
    await signIn.approve();
    expect(await signIn.done).toBeUndefined();
    expect(existsSync(`${browser}.opened`)).toBe(opens);
  });

  it("does not say a browser appeared when the opener cannot be started", async () => {
    const browser = join(directory, "xdg-open");
    writeFileSync(browser, `#!${join(directory, "missing")}\n`);
    chmodSync(browser, 0o755);

    const signIn = run({ env: { PATH: directory, DISPLAY: ":0" } });

    await signIn.seen("if nothing appears, open that address yourself");
    await signIn.approve();
    expect(await signIn.done).toBeUndefined();
  });

  it("says the browser has to be on this computer when there is no terminal and nothing was opened", async () => {
    const signIn = run({ args: ["--no-browser"] });

    await signIn.seen("The browser has to be on this computer");
    expect(signIn.shown()).toContain("Run this command in a terminal to be able to paste the address");
    await signIn.approve();
    expect(await signIn.done).toBeUndefined();
  });

  it("ignores a configured jiraHost that is not a string", async () => {
    const signIn = run({ configured: { jiraHost: 123 } });
    await signIn.approve();

    expect(await signIn.done).toBeUndefined();
    expect(signIn.result()).toContain("on acme.atlassian.net");
  });

  it.each([
    ["JIRA_API_TOKEN", { JIRA_API_TOKEN: "api-secret" }],
    ["JIRA_OAUTH_TOKEN", { JIRA_OAUTH_TOKEN: "oauth-secret", JIRA_TOKEN: "api-secret" }],
  ])("warns that %s will be used instead of the login", async (variable, env) => {
    const signIn = run({ env });
    await signIn.approve();

    await signIn.done;
    expect(signIn.shown()).toContain(`${variable} is set, so it will be used instead`);
    expect(signIn.shown()).not.toContain("secret");
  });

  it("signs in again over a saved login, with no notice about a variable", async () => {
    const first = run();
    await first.approve();
    await first.done;
    const { id } = JSON.parse(readFileSync(loginFile(), "utf8")) as { id: string };

    const again = run();
    await again.approve();

    expect(await again.done).toBeUndefined();
    expect(again.result()).toContain("Signed in for Jira and Confluence on acme.atlassian.net.");
    expect(again.shown()).not.toContain("is set, so it will be used instead");
    expect((JSON.parse(readFileSync(loginFile(), "utf8")) as { id: string }).id).not.toBe(id);
  });

  it.each(["80", "65536", "1e4", "abc"])("refuses --port %s", async (port) => {
    const signIn = run({ args: ["--port", port] });

    expect(await signIn.done).toMatchObject({ name: "InvalidSignInPortError" });
  });

  it("comes back to the port given with --port", async () => {
    const first = run();
    const port = new URL(await first.address()).searchParams.get("port") ?? "";
    await first.approve();
    await first.done;

    const signIn = run({ args: ["--port", port] });

    expect(new URL(await signIn.address()).searchParams.get("port")).toBe(port);
    await signIn.approve();
    await signIn.done;
  });
});
