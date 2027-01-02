import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OAuthJiraConnection } from "../../../tasks/jira-task-tracker/jira-connection/jira-connection.schema.js";
import { FileJiraLoginStore } from "../../jira-login/file-jira-login-store.js";
import { UnsavedJiraLoginError } from "../../jira-login/jira-login-errors.js";
import type { JiraLogin } from "../../jira-login/jira-login.schema.js";
import { installFakeSecurity } from "../../keychain/__tests__/fake-security.js";
import { LoginLockUnavailableError } from "../../login-lock/login-lock-errors.js";
import {
  ChangedJiraLoginError,
  EndedJiraLoginError,
  NoSavedJiraLoginError,
  UnavailableJiraSignInServiceError,
  UntrustedSignInServiceError,
} from "../renewal-errors.js";
import { SavedLoginJiraAccessTokenSource } from "../saved-login-jira-access-token-source.js";
import { renewedBody, send, startFakeSignInService, type FakeSignInService } from "./fake-sign-in-service.js";
import { signInWith, verifier } from "./saved-jira-login.js";

const minuteMs = 60_000;
const asRoot = process.getuid?.() === 0;

describe("SavedLoginJiraAccessTokenSource", () => {
  let home: string;
  let service: FakeSignInService;
  let store: FileJiraLoginStore;
  let source: SavedLoginJiraAccessTokenSource;

  beforeEach(async () => {
    home = mkdtempSync(join(tmpdir(), "fr-renewal-"));
    service = await startFakeSignInService();
    store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" });
    source = new SavedLoginJiraAccessTokenSource({ store });
  });
  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await service.close();
    if (existsSync(join(home, "auth"))) chmodSync(join(home, "auth"), 0o700);
    rmSync(home, { recursive: true, force: true });
  });

  const signIn = (minutesLeft: number): Promise<JiraLogin> => store.replace(signInWith(service.address, minutesLeft));
  const saved = (): Promise<JiraLogin | undefined> => store.read();
  const anotherSignIn = (login: JiraLogin, minutesLeft: number): JiraLogin => ({
    ...login,
    id: "99999999-2222-4333-8444-555555555555",
    accessToken: {
      ...login.accessToken,
      value: "theirs",
      expiresAt: new Date(Date.now() + minutesLeft * minuteMs).toISOString(),
    },
  });
  const lockPath = (): string => `${store.path()}.lock`;
  const readOnlyFolder = (): void => chmodSync(join(home, "auth"), 0o500);

  it("gives the OAuth connection its access token", async () => {
    await signIn(60);
    const accessToken: OAuthJiraConnection["accessToken"] = (refused) => source.accessToken(refused);

    await expect(accessToken()).resolves.toBe("access-1");
  });

  it("returns a token with more than 10 minutes left without a lock, a keychain read or a request", async () => {
    const folder = join(home, "tool");
    mkdirSync(folder);
    const security = installFakeSecurity(folder);
    const mac = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "darwin", securityPath: security.path });
    await mac.replace(signInWith(service.address, 11));
    const callsAfterSignIn = security.calls().length;
    writeFileSync(lockPath(), "another-holder");

    await expect(new SavedLoginJiraAccessTokenSource({ store: mac }).accessToken()).resolves.toBe("access-1");
    expect(security.calls()).toHaveLength(callsAfterSignIn);
    expect(service.requests).toHaveLength(0);
  });

  it("renews with the verifier the keychain holds", async () => {
    const folder = join(home, "tool");
    mkdirSync(folder);
    const security = installFakeSecurity(folder);
    const mac = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "darwin", securityPath: security.path });
    await mac.replace(signInWith(service.address, 5));

    await expect(new SavedLoginJiraAccessTokenSource({ store: mac }).accessToken()).resolves.toBe("access-2");
    expect(service.requests[0]?.body).toEqual({ login: "sealed-1", verifier });
    expect(readFileSync(mac.path(), "utf8")).not.toContain(verifier);
  });

  it("renews a token with less than 10 minutes left and saves the next generation", async () => {
    const before = await signIn(9);

    await expect(source.accessToken()).resolves.toBe("access-2");
    expect(service.requests).toMatchObject([
      { method: "POST", path: "/refresh", body: { login: "sealed-1", verifier } },
    ]);
    expect(await saved()).toMatchObject({
      id: before.id,
      generation: 2,
      login: "sealed-2",
      accessToken: { value: "access-2" },
      signedInAt: before.signedInAt,
    });
    expect((await saved())?.renewedAt).not.toBe(before.renewedAt);
    expect(existsSync(lockPath())).toBe(false);
  });

  it("saves the new login while it still holds the lock", async () => {
    await signIn(-1);
    const update = store.update.bind(store);
    const lockedDuringSave: boolean[] = [];
    vi.spyOn(store, "update").mockImplementation(async (login) => {
      lockedDuringSave.push(existsSync(lockPath()));
      await update(login);
      lockedDuringSave.push(existsSync(lockPath()));
    });

    await source.accessToken();

    expect(lockedDuringSave).toEqual([true, true]);
  });

  it("shares one renewal between sources in a process", async () => {
    await signIn(-1);
    const sources = [source, new SavedLoginJiraAccessTokenSource({ store }), source];

    await expect(Promise.all(sources.map((each) => each.accessToken()))).resolves.toEqual([
      "access-2",
      "access-2",
      "access-2",
    ]);
    expect(service.requests).toHaveLength(1);
  });

  it("renews a refused token once, though it has not expired", async () => {
    await signIn(60);

    await expect(Promise.all([source.accessToken("access-1"), source.accessToken("access-1")])).resolves.toEqual([
      "access-2",
      "access-2",
    ]);
    await expect(source.accessToken("access-1")).resolves.toBe("access-2");
    expect(service.requests).toHaveLength(1);
  });

  it("does not give a caller the refused token from a renewal it joined", async () => {
    await signIn(5);
    service.answer((response) => {
      service.answer((next) => send(next, 200, renewedBody(2)));
      send(response, 502, {});
    });

    const first = source.accessToken();
    const joined = source.accessToken("access-1");

    await expect(first).resolves.toBe("access-1");
    await expect(joined).rejects.toThrow(UnavailableJiraSignInServiceError);
  });

  it("returns a working token while another process holds the lock", async () => {
    await signIn(5);
    writeFileSync(lockPath(), "another-holder");

    await expect(source.accessToken()).resolves.toBe("access-1");
    expect(service.requests).toHaveLength(0);
  });

  it("reads the file again while it waits for another process to renew", async () => {
    const login = await signIn(-1);
    writeFileSync(lockPath(), "another-holder");
    const renewed = source.accessToken();

    await new Promise((resolve) => setTimeout(resolve, 300));
    await store.update({ ...login, generation: 2, accessToken: { ...login.accessToken, value: "theirs", expiresAt: new Date(Date.now() + 60 * minuteMs).toISOString() } });

    await expect(renewed).resolves.toBe("theirs");
    expect(service.requests).toHaveLength(0);
  });

  it("says to sign in when nobody is signed in", async () => {
    await expect(source.accessToken()).rejects.toThrow(NoSavedJiraLoginError);
  });

  it("drops the answer when the person signed out during the renewal", async () => {
    await signIn(5);
    service.answer((response) => {
      rmSync(store.path());
      send(response, 200, renewedBody(2));
    });

    await expect(source.accessToken()).rejects.toThrow(NoSavedJiraLoginError);
    expect(existsSync(store.path())).toBe(false);
  });

  it.each([
    { answered: "a renewal", status: 200 },
    { answered: "a refusal", status: 401 },
  ])("uses a new sign-in made during the renewal, dropping $answered", async ({ status }) => {
    const login = await signIn(-1);
    const theirs = anotherSignIn(login, 60);
    service.answer((response) => {
      writeFileSync(store.path(), JSON.stringify(theirs));
      send(response, status, renewedBody(2));
    });

    await expect(source.accessToken()).resolves.toBe("theirs");
    expect(await saved()).toEqual(theirs);
  });

  it.each([
    { holds: "an expired token", minutesLeft: -1, refused: undefined, marks: {}, raised: ChangedJiraLoginError },
    { holds: "the refused token", minutesLeft: 60, refused: "theirs", marks: {}, raised: ChangedJiraLoginError },
    {
      holds: "an expired token and has ended",
      minutesLeft: -1,
      refused: undefined,
      marks: { refusedAt: "2026-12-01T00:00:00Z" },
      raised: EndedJiraLoginError,
    },
    {
      holds: "an expired token and a wait for the service",
      minutesLeft: -1,
      refused: undefined,
      marks: { retryAt: "2999-01-01T00:00:00Z" },
      raised: UnavailableJiraSignInServiceError,
    },
  ])("gives no token when the login saved during the renewal holds $holds", async ({ minutesLeft, refused, marks, raised }) => {
    const theirs = { ...anotherSignIn(await signIn(-1), minutesLeft), ...marks };
    service.answer((response) => {
      writeFileSync(store.path(), JSON.stringify(theirs));
      send(response, 200, renewedBody(2));
    });

    await expect(source.accessToken(refused)).rejects.toThrow(raised);
    expect(await saved()).toEqual(theirs);
    expect(service.requests).toHaveLength(1);
  });

  it("does not save a renewal once another process has taken the lock over", async () => {
    const before = await signIn(-1);
    service.answer((response) => {
      writeFileSync(lockPath(), "another-holder");
      send(response, 200, renewedBody(2));
    });

    await expect(source.accessToken()).rejects.toThrow(UnsavedJiraLoginError);
    expect(await saved()).toEqual(before);
    expect(readFileSync(lockPath(), "utf8")).toBe("another-holder");
  });

  it.skipIf(asRoot)("keeps the saved login, and a token that works, when the disk refuses the save", async () => {
    const before = await signIn(5);
    service.answer((response) => {
      readOnlyFolder();
      send(response, 200, renewedBody(2));
    });

    await expect(source.accessToken()).resolves.toBe("access-1");
    expect(await saved()).toEqual(before);
  });

  it.skipIf(asRoot)("says the login was not saved when the disk refuses it and no token works", async () => {
    await signIn(-1);
    service.answer((response) => {
      readOnlyFolder();
      send(response, 200, renewedBody(2));
    });

    await expect(source.accessToken()).rejects.toThrow(UnsavedJiraLoginError);
  });

  it.skipIf(asRoot)("never renews when the lock cannot be made", async () => {
    await signIn(5);
    readOnlyFolder();

    await expect(source.accessToken()).resolves.toBe("access-1");
    await expect(source.accessToken("access-1")).rejects.toThrow(LoginLockUnavailableError);
    expect(service.requests).toHaveLength(0);
  });

  it("marks a login the service refuses and asks no more", async () => {
    await signIn(5);
    service.answer((response) => send(response, 401, { statusCode: 401, code: "SIGN_IN_AGAIN" }));

    await expect(source.accessToken()).rejects.toThrow(EndedJiraLoginError);
    await expect(source.accessToken()).rejects.toThrow("flight-rules auth login jira");
    expect((await saved())?.refusedAt).toBeDefined();
    expect((await saved())?.login).toBe("sealed-1");
    expect(service.requests).toHaveLength(1);
  });

  it.each([
    { answer: "429 with Retry-After", status: 429, headers: { "Retry-After": "120" }, seconds: 120 },
    { answer: "429 with an unreadable Retry-After", status: 429, headers: { "Retry-After": "soon" }, seconds: 30 },
    { answer: "502", status: 502, headers: {}, seconds: 30 },
    { answer: "a 200 that holds no login", status: 200, headers: {}, seconds: 30 },
  ])("uses a working token after $answer and waits before asking again", async ({ status, headers, seconds }) => {
    await signIn(5);
    service.answer((response) => send(response, status, {}, headers));
    const askedAt = Date.now();

    await expect(source.accessToken()).resolves.toBe("access-1");
    await expect(source.accessToken()).resolves.toBe("access-1");
    await expect(source.accessToken("access-1")).rejects.toThrow(UnavailableJiraSignInServiceError);

    const waitMs = Date.parse((await saved())?.retryAt ?? "") - askedAt;
    expect(waitMs).toBeGreaterThanOrEqual(seconds * 1000);
    expect(waitMs).toBeLessThan(seconds * 1000 + 5000);
    expect(service.requests).toHaveLength(1);
  });

  it("renews with the same login once the wait after a lost answer is over", async () => {
    await signIn(-1);
    service.answer((response) => {
      service.answer((next) => send(next, 200, renewedBody(2)));
      response.destroy();
    });

    await expect(source.accessToken()).rejects.toThrow(UnavailableJiraSignInServiceError);
    await expect(source.accessToken()).rejects.toThrow(UnavailableJiraSignInServiceError);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31_000);

    await expect(source.accessToken()).resolves.toBe("access-2");
    expect(service.requests.map((request) => request.body)).toEqual([
      { login: "sealed-1", verifier },
      { login: "sealed-1", verifier },
    ]);
    expect((await saved())?.retryAt).toBeUndefined();
  });

  it("uses a working token when there is no network", async () => {
    await signIn(5);
    await service.close();

    await expect(source.accessToken()).resolves.toBe("access-1");
    expect((await saved())?.retryAt).toBeDefined();
    expect((await saved())?.refusedAt).toBeUndefined();
  });

  it("sends the login nowhere that is not https", async () => {
    await store.replace(signInWith("http://sign-in.invalid", -1));

    await expect(source.accessToken()).rejects.toThrow(UntrustedSignInServiceError);
  });

  it("names no token, login or verifier in what it raises", async () => {
    await signIn(-1);
    service.answer((response) => send(response, 502, { message: "sealed-1" }));

    const error: unknown = await source.accessToken().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnavailableJiraSignInServiceError);
    expect(`${String(error)}${JSON.stringify(error)}`).not.toMatch(new RegExp(`access-1|sealed-1|${verifier}`));
    expect(error).not.toHaveProperty("cause");
  });
});
