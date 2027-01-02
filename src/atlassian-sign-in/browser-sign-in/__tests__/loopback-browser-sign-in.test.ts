import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeSecurity } from "../../keychain/__tests__/fake-security.js";
import type { LoopbackBrowserSignInProps } from "../loopback-browser-sign-in.schema.js";
import { LoopbackBrowserSignIn } from "../loopback-browser-sign-in.js";
import {
  acme,
  answerJson,
  beta,
  jiraCloudId,
  otherCloudId,
  redirectedTo,
  secretAccessToken,
  secretLogin,
  startFakeSignInService,
  type FakeSignInBehaviour,
  type FakeSignInService,
} from "./fake-sign-in-service.js";

let directory: string;
let service: FakeSignInService;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "browser-sign-in-"));
  service = await startFakeSignInService();
});

afterEach(async () => {
  await service.close();
  rmSync(directory, { recursive: true, force: true });
});

const signInWith = (props: Partial<LoopbackBrowserSignInProps> = {}): LoopbackBrowserSignIn =>
  new LoopbackBrowserSignIn({
    env: { FLIGHT_RULES_HOME: directory },
    platform: "linux",
    serviceUrl: service.serviceUrl,
    sitesUrl: service.sitesUrl,
    ...props,
  });

const loginFile = (): string => join(directory, "auth", "jira.json");

const signedIn = async (signIn: LoopbackBrowserSignIn) => {
  const attempt = await signIn.start();
  await fetch(attempt.address);
  const approval = await attempt.approval;
  return signIn.save(approval, jiraCloudId);
};

const failureOf = async (signIn: LoopbackBrowserSignIn): Promise<Error> => {
  const attempt = await signIn.start();
  await fetch(attempt.address);
  return attempt.approval.then(
    () => {
      throw new Error("the sign-in succeeded");
    },
    (error: Error) => error,
  );
};

const callbackOf = (startAddress: string, query: Record<string, string>): string => {
  const port = new URL(startAddress).searchParams.get("port") ?? "";
  return `http://127.0.0.1:${port}/callback?${new URLSearchParams(query).toString()}`;
};

const stateOf = (startAddress: string): string => new URL(startAddress).searchParams.get("state") ?? "";

describe("a sign-in through the browser", () => {
  it("sends the browser to the service with a port, a state and the verifier's challenge", async () => {
    const attempt = await signInWith().start();
    const address = new URL(attempt.address);

    await fetch(attempt.address);
    const approval = await attempt.approval;

    expect(attempt.address.startsWith(`${service.serviceUrl}/start?`)).toBe(true);
    expect(address.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(address.searchParams.get("challenge")).toBe(createHash("sha256").update(approval.verifier).digest("base64url"));
    expect(attempt.address).not.toContain(approval.verifier);
  });

  it("gives what was approved and saves nothing until asked", async () => {
    const attempt = await signInWith().start();
    await fetch(attempt.address);
    const approval = await attempt.approval;

    expect(approval).toMatchObject({
      service: service.serviceUrl,
      login: secretLogin,
      accessToken: { value: secretAccessToken, expiresAt: "2030-01-01T00:00:00.000Z", scope: "read:jira-work offline_access" },
      sites: [{ host: "acme.atlassian.net", cloudId: jiraCloudId, name: "acme", confluence: true }],
    });
    expect(() => readFileSync(loginFile())).toThrow();
  });

  it("saves every site with the chosen one first", async () => {
    service.behaviour.resources = [...acme, beta];
    const signIn = signInWith();
    const attempt = await signIn.start();
    await fetch(attempt.address);

    const saved = await signIn.save(await attempt.approval, otherCloudId);

    expect(saved.sites.map((site) => site.host)).toEqual(["beta.atlassian.net", "acme.atlassian.net"]);
    expect(JSON.parse(readFileSync(loginFile(), "utf8"))).toEqual(saved);
  });

  it("answers the browser with a fixed page that repeats nothing from the request", async () => {
    const attempt = await signInWith().start();
    const callback = await redirectedTo(attempt.address);

    const response = await fetch(`${callback}&extra=<script>hello</script>`);
    const page = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(page).toContain("terminal");
    expect(page).not.toContain("hello");
    expect(page).not.toContain(stateOf(attempt.address));
    await attempt.approval;
  });

  it("stops listening once it has its answer", async () => {
    const attempt = await signInWith().start();
    const callback = await redirectedTo(attempt.address);
    await (await fetch(callback)).text();
    await attempt.approval;

    await expect(fetch(callback)).rejects.toThrow();
  });

  it("ignores requests and pastes that are not its answer, and keeps waiting", async () => {
    const attempt = await signInWith().start();
    const state = stateOf(attempt.address);
    const wrong = callbackOf(attempt.address, { ticket: "stolen", state: "x".repeat(43) });
    const empty = callbackOf(attempt.address, { state });

    expect((await fetch(wrong)).status).toBe(404);
    expect((await fetch(empty)).status).toBe(404);
    expect((await fetch(callbackOf(attempt.address, { error: "access_denied", state: "other" }))).status).toBe(404);
    expect((await fetch(callbackOf(attempt.address, { ticket: "t", state }), { method: "POST" })).status).toBe(404);
    expect((await fetch(callbackOf(attempt.address, { ticket: "t", state }).replace("/callback", "/other"))).status).toBe(404);
    for (const pasted of [wrong, empty, "not an address", "http://", ""]) expect(attempt.paste(pasted)).toBe(false);
    expect(service.tokenRequests()).toHaveLength(0);

    await fetch(attempt.address);
    await expect(attempt.approval).resolves.toMatchObject({ login: secretLogin });
    expect(service.tokenRequests()).toHaveLength(1);
  });

  it("takes a pasted address, and sends its ticket once even when the browser arrives too", async () => {
    const attempt = await signInWith().start();
    const callback = await redirectedTo(attempt.address);

    const browser = fetch(callback).catch(() => undefined);
    const first = attempt.paste(`  ${callback}  `);
    const second = attempt.paste(callback);

    await attempt.approval;
    await browser;
    expect([first, second]).toEqual([true, false]);
    expect(service.tokenRequests()).toHaveLength(1);
  });

  it("can be saved over an earlier login, which it replaces", async () => {
    const first = await signedIn(signInWith());
    const second = await signedIn(signInWith());

    expect(second.id).not.toBe(first.id);
    expect(JSON.parse(readFileSync(loginFile(), "utf8"))).toMatchObject({ id: second.id });
  });

  it("refuses to start over a damaged login file", async () => {
    mkdirSync(join(directory, "auth"), { recursive: true });
    writeFileSync(loginFile(), "{");

    await expect(signInWith().start()).rejects.toMatchObject({ name: "DamagedJiraLoginError" });
  });

  it("says to pick another port when the asked one is taken", async () => {
    const holder = createServer();
    await new Promise<void>((resolve) => holder.listen(0, "127.0.0.1", resolve));
    const { port } = holder.address() as AddressInfo;

    await expect(signInWith().start({ port })).rejects.toMatchObject({
      name: "SignInPortTakenError",
      message: expect.stringContaining("--port"),
    });
    holder.close();
  });

  it("gives up when nobody answers in time", async () => {
    const attempt = await signInWith({ waitMs: 20 }).start();

    await expect(attempt.approval).rejects.toMatchObject({ name: "SignInTimedOutError" });
    expect(attempt.paste(callbackOf(attempt.address, { ticket: "t", state: stateOf(attempt.address) }))).toBe(false);
  });

  it("ends with a named error when cancelled, also before anyone awaits it", async () => {
    const attempt = await signInWith().start();

    attempt.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));

    await expect(attempt.approval).rejects.toMatchObject({ name: "SignInCancelledError" });
    await expect(fetch(callbackOf(attempt.address, {}))).rejects.toThrow();
  });

  it("ends when cancelled while the ticket is being redeemed", async () => {
    service.behaviour.token = () => undefined;
    const attempt = await signInWith().start();
    await fetch(attempt.address);
    await expect.poll(() => service.tokenRequests().length).toBe(1);

    attempt.cancel();

    await expect(attempt.approval).rejects.toMatchObject({ name: "SignInCancelledError" });
  });

  it.each(["https://example.com", "http://127.0.0.1:1"])("accepts the service address %s", (serviceUrl) => {
    expect(() => signInWith({ serviceUrl })).not.toThrow();
  });

  it.each(["http://example.com", "http://localhost:1", "ftp://127.0.0.1"])("refuses the service address %s", (serviceUrl) => {
    expect(() => signInWith({ serviceUrl })).toThrow("https");
  });
});

describe("a sign-in that fails", () => {
  const failures: [string, FakeSignInBehaviour, string, string][] = [
    ["the person declines", { error: "access_denied" }, "SignInDeclinedError", "not approved"],
    ["Atlassian fails", { error: "provider_error" }, "SignInFailedAtAtlassianError", "Atlassian"],
    ["the ticket is refused", { token: (r) => answerJson(r, 400, {}) }, "SignInAnswerRefusedError", "Run the command again"],
    ["the limit is reached", { token: (r) => answerJson(r, 429, {}, { "retry-after": "42" }) }, "SignInRateLimitedError", "42 seconds"],
    ["the limit has no time", { token: (r) => answerJson(r, 429, {}) }, "SignInRateLimitedError", "a little"],
    ["the service cannot reach Atlassian", { token: (r) => answerJson(r, 502, {}) }, "AtlassianUnavailableForSignInError", "Atlassian"],
    ["the service breaks", { token: (r) => answerJson(r, 500, {}) }, "UnexpectedSignInStatusError", "500"],
    ["the token answer has another shape", { token: (r) => answerJson(r, 200, { login: "x" }) }, "MalformedSignInAnswerError", "sign-in service"],
    ["the token answer is not JSON", { token: (r) => r.writeHead(200).end("<html>") }, "MalformedSignInAnswerError", "sign-in service"],
    ["the token route redirects", { token: (r) => r.writeHead(307, { location: "/flight-rules/token" }).end() }, "SignInUnreachableError", "sign-in service"],
    ["the token connection drops", { token: (r) => r.socket?.destroy() }, "SignInUnreachableError", "sign-in service"],
    ["the sites list is refused", { sites: (r) => answerJson(r, 401, {}) }, "UnexpectedSignInStatusError", "Atlassian"],
    ["the sites list has another shape", { sites: (r) => answerJson(r, 200, {}) }, "MalformedSignInAnswerError", "Atlassian"],
    ["the sites list redirects", { sites: (r) => r.writeHead(302, { location: "/elsewhere" }).end() }, "SignInUnreachableError", "Atlassian"],
    ["no site has Jira", { resources: [{ ...beta, scopes: ["read:servicedesk-request"] }] }, "NoJiraSiteError", "No Jira site"],
  ];

  it.each(failures)("when %s, names the failure and keeps the earlier login", async (_case, behaviour, name, text) => {
    const security = installFakeSecurity(directory);
    const onMac = { platform: "darwin" as const, securityPath: security.path };
    const earlier = await signedIn(signInWith(onMac));
    const file = readFileSync(loginFile(), "utf8");
    const entry = security.entry(earlier.id);
    const calls = security.calls();
    const sent = service.tokenRequests().length;
    Object.assign(service.behaviour, behaviour);

    const failure = await failureOf(signInWith(onMac));

    expect(failure.name).toBe(name);
    expect(failure.message).toContain(text);
    expect(failure.cause).toBeUndefined();
    for (const secret of [secretAccessToken, secretLogin, "ticket="]) expect(failure.message).not.toContain(secret);
    expect(readFileSync(loginFile(), "utf8")).toBe(file);
    expect(security.entry(earlier.id)).toBe(entry);
    expect(security.calls()).toEqual(calls);
    expect(service.tokenRequests()).toHaveLength(sent + (behaviour.error === undefined ? 1 : 0));
  });

  it.each([
    ["token", "the sign-in service"],
    ["sites", "Atlassian"],
  ] as const)("does not wait forever for the %s answer", async (route, party) => {
    service.behaviour[route] = (response) => response.writeHead(200).write("{");

    const failure = await failureOf(signInWith({ requestTimeoutMs: 100 }));

    expect(failure).toMatchObject({ name: "SignInRequestTimedOutError", message: expect.stringContaining(party) });
  });

  it("sends the ticket once even when the service fails", async () => {
    service.behaviour.token = (response) => answerJson(response, 502, {});

    await failureOf(signInWith());

    expect(service.tokenRequests()).toHaveLength(1);
  });

  it("keeps the earlier login when the keychain refuses the new one", async () => {
    const security = installFakeSecurity(directory);
    const earlier = await signedIn(signInWith({ platform: "darwin", securityPath: security.path }));
    const file = readFileSync(loginFile(), "utf8");
    const broken = join(directory, "broken");
    mkdirSync(broken);
    const refusing = installFakeSecurity(broken, { add: "exit 51" });

    await expect(signedIn(signInWith({ platform: "darwin", securityPath: refusing.path }))).rejects.toMatchObject({
      name: "KeychainRefusedError",
    });
    expect(readFileSync(loginFile(), "utf8")).toBe(file);
    expect(security.entry(earlier.id)).toBeDefined();
  });
});
