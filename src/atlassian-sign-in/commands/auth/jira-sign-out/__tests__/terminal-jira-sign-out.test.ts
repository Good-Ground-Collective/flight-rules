import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { FileJiraLoginStore } from "../../../../jira-login/file-jira-login-store.js";
import { installFakeSecurity, type FakeSecurityAnswers } from "../../../../keychain/__tests__/fake-security.js";
import { renewedBody, send, startFakeSignInService } from "../../../../renewal/__tests__/fake-sign-in-service.js";
import { saveFileLogin, signInWith } from "../../../../renewal/__tests__/saved-jira-login.js";
import { SavedLoginJiraAccessTokenSource } from "../../../../renewal/saved-login-jira-access-token-source.js";
import { createAuthCommand } from "../../command.js";

const howToRemoveAccess = "https://id.atlassian.com/manage-profile/apps";

let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "auth-logout-"));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

async function logout(keychain?: string) {
  const output = new PassThrough();
  let result = "";
  output.on("data", (chunk) => (result += String(chunk)));

  const command = createAuthCommand({
    env: { FLIGHT_RULES_HOME: home },
    ...(keychain === undefined ? { platform: "linux" } : { platform: "darwin", securityPath: keychain }),
    output,
    configuredValues: () => ({}),
  });
  const error = await command.parseAsync(["logout"], { from: "user" }).then(
    () => undefined,
    (failure: Error) => failure,
  );
  return { error, result };
}

const authFolder = (): string => join(home, "auth");

async function saveKeychainLogin(answers: FakeSecurityAnswers = {}, service = "http://127.0.0.1:9", minutesLeft = 60) {
  const security = installFakeSecurity(home, answers);
  const store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "darwin", securityPath: security.path });
  const saved = await store.replace(signInWith(service, minutesLeft));
  return { security, store, saved };
}

describe("auth logout", () => {
  it("removes the login file and says how to remove the access in Atlassian", async () => {
    await saveFileLogin(home);

    const run = await logout();

    expect(run.error).toBeUndefined();
    expect(run.result).toContain("Signed out of Jira");
    expect(run.result).toContain(howToRemoveAccess);
    expect(readdirSync(authFolder())).toEqual([]);
  });

  it("removes the keychain entry too", async () => {
    const { security, saved } = await saveKeychainLogin();

    const run = await logout(security.path);

    expect(run.error).toBeUndefined();
    expect(security.entry(saved.id)).toBeUndefined();
    expect(readdirSync(authFolder())).toEqual([]);
  });

  it("says that nobody is signed in, and removes what a killed save left", async () => {
    mkdirSync(authFolder(), { recursive: true });
    writeFileSync(join(authFolder(), ".0123456789ab.tmp"), "a whole login");

    const run = await logout();

    expect(run).toEqual({ error: undefined, result: "Nobody is signed in to Jira.\n" });
    expect(readdirSync(authFolder())).toEqual([]);
  });

  it("names the entry the keychain kept, and still says how to remove the access", async () => {
    const { security, store, saved } = await saveKeychainLogin({ remove: "exit 51" });

    const run = await logout(security.path);

    expect(run.error?.message).toContain(`removed from this computer, but its keychain entry was not (service flight-rules, account ${saved.id})`);
    expect(run.result).toContain(howToRemoveAccess);
    expect(existsSync(store.path())).toBe(false);
  });

  it("waits for a renewal underway, which then cannot bring the login back", async () => {
    const service = await startFakeSignInService();
    onTestFinished(() => service.close());
    service.answer((response) => void setTimeout(() => send(response, 200, renewedBody(2)), 400));
    const { security, store, saved } = await saveKeychainLogin({}, service.address, -1);
    const renewal = new SavedLoginJiraAccessTokenSource({ store }).accessToken();
    await service.received(1);

    const run = await logout(security.path);

    expect(await renewal).toBe("access-2");
    expect(run.error).toBeUndefined();
    expect(security.entry(saved.id)).toBeUndefined();
    expect(readdirSync(authFolder())).toEqual([]);
  });
});
