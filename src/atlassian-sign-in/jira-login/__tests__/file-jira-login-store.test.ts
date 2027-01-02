import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeSecurity, type FakeSecurityAnswers } from "../../keychain/__tests__/fake-security.js";
import {
  KeychainNotSavedError,
  KeychainRefusedError,
  KeychainTimeoutError,
} from "../../keychain/keychain-errors.js";
import { FileJiraLoginStore } from "../file-jira-login-store.js";
import {
  DamagedJiraLoginError,
  MissingJiraVerifierError,
  NoKeychainForJiraLoginError,
  UnremovedJiraKeychainEntryError,
  UnreadableJiraLoginError,
  UnsavedJiraLoginError,
} from "../jira-login-errors.js";
import type { NewJiraLogin } from "../jira-login.schema.js";

const verifier = "k".repeat(43);
const otherVerifier = "m".repeat(43);

const hang = `trap '' TERM; /bin/sleep 5 & wait`;

const signIn = (overrides: Partial<NewJiraLogin> = {}): NewJiraLogin => ({
  service: "https://sign-in.invalid",
  login: "sealed-login-value",
  verifier,
  accessToken: { value: "access-token-value", expiresAt: "2027-01-02T10:00:00.000Z", scope: "read:jira-work" },
  sites: [{ host: "acme.invalid", cloudId: "11111111-2222-3333-4444-555555555555", name: "Acme" }],
  signedInAt: "2027-01-02T09:00:00.000Z",
  renewedAt: "2027-01-02T09:00:00.000Z",
  ...overrides,
});

describe("FileJiraLoginStore", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "fr-jira-login-"));
  });
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const setUp = (platform: "darwin" | "linux", answers: FakeSecurityAnswers = {}) => {
    const fake = installFakeSecurity(directory, answers);
    const store = new FileJiraLoginStore({
      env: { FLIGHT_RULES_HOME: join(directory, "state") },
      home: directory,
      platform,
      securityPath: fake.path,
    });
    return { fake, store };
  };
  const failureOf = (operation: Promise<unknown>): Promise<Error> =>
    operation.then(
      () => {
        throw new Error("expected a failure");
      },
      (error: Error) => error,
    );
  const everythingIn = (error: Error): string =>
    `${error.message}\n${error.stack}\n${inspect(error, { showHidden: true, depth: 10 })}`;

  it("reads as signed out before anything is saved", async () => {
    await expect(setUp("darwin").store.read()).resolves.toBeUndefined();
  });

  it("keeps the login in auth/jira.json under the home it is given", () => {
    const store = new FileJiraLoginStore({ env: {}, home: directory, platform: "linux" });

    expect(store.path()).toBe(join(directory, ".flight-rules", "auth", "jira.json"));
  });

  it("keeps the verifier in the keychain and out of the file", async () => {
    const { fake, store } = setUp("darwin");

    const saved = await store.replace(signIn());

    expect(saved.verifier).toEqual({ keptIn: "keychain" });
    expect(saved.generation).toBe(1);
    expect(readFileSync(store.path(), "utf8")).not.toContain(verifier);
    expect(fake.entry(saved.id)).toBe(`fr1.${verifier}`);
    await expect(store.read()).resolves.toEqual(saved);
    await expect(store.verifier(saved)).resolves.toBe(verifier);
  });

  it("puts the verifier in the file without a keychain, and says so", async () => {
    const { fake, store } = setUp("linux");

    const saved = await store.replace(signIn());

    expect(saved.verifier).toEqual({ keptIn: "file", value: verifier });
    await expect(store.verifier(saved)).resolves.toBe(verifier);
    expect(fake.calls()).toEqual([]);
  });

  it.each(["darwin", "linux"] as const)("leaves only an owner-readable file on %s, even over a shared one", async (platform) => {
    const { store } = setUp(platform);
    await store.replace(signIn());
    chmodSync(store.path(), 0o644);

    await store.replace(signIn());

    expect(statSync(store.path()).mode & 0o777).toBe(0o600);
    expect(readdirSync(dirname(store.path()))).toEqual(["jira.json"]);
  });

  it("saves a renewal without touching the keychain", async () => {
    const { fake, store } = setUp("darwin");
    const saved = await store.replace(signIn());
    const calls = fake.calls().length;

    await store.update({ ...saved, generation: 2, login: "renewed-sealed-login" });

    await expect(store.read()).resolves.toMatchObject({ id: saved.id, generation: 2, login: "renewed-sealed-login" });
    expect(fake.calls()).toHaveLength(calls);
  });

  it("removes the earlier entry once a new sign-in is saved", async () => {
    const { fake, store } = setUp("darwin");
    const first = await store.replace(signIn());

    const second = await store.replace(signIn({ verifier: otherVerifier }));

    expect(second.id).not.toBe(first.id);
    expect(fake.entry(first.id)).toBeUndefined();
    expect(fake.entry(second.id)).toBe(`fr1.${otherVerifier}`);
  });

  it("keeps the new sign-in when the earlier entry cannot be removed", async () => {
    const { store } = setUp("darwin", { remove: "exit 51" });
    await store.replace(signIn());

    const second = await store.replace(signIn({ verifier: otherVerifier }));

    await expect(store.read()).resolves.toEqual(second);
  });

  it.skipIf(process.getuid?.() === 0)("keeps the earlier login, and no new entry, when the file cannot be written", async () => {
    const { store } = setUp("darwin");
    const first = await store.replace(signIn());
    chmodSync(dirname(store.path()), 0o500);

    const failure = await failureOf(store.replace(signIn({ verifier: otherVerifier })));
    chmodSync(dirname(store.path()), 0o700);

    expect(failure).toBeInstanceOf(UnsavedJiraLoginError);
    expect(failure.message).toContain("EACCES");
    expect(everythingIn(failure)).not.toContain(otherVerifier);
    await expect(store.read()).resolves.toEqual(first);
    await expect(store.verifier(first)).resolves.toBe(verifier);
    expect(readdirSync(directory).filter((name) => name.startsWith("entry-"))).toEqual([`entry-${first.id}`]);
  });

  it("keeps the earlier login when the keychain refuses the new one", async () => {
    const { store } = setUp("linux");
    const first = await store.replace(signIn());
    const refusing = setUp("darwin", { add: "exit 51" }).store;

    await expect(refusing.replace(signIn({ verifier: otherVerifier }))).rejects.toBeInstanceOf(KeychainRefusedError);

    await expect(refusing.read()).resolves.toEqual(first);
  });

  const entries = (): string[] => readdirSync(directory).filter((name) => name.startsWith("entry-"));

  it.each([
    { readBack: "does not match", answers: { add: `printf 'fr1.%s\\n' "${"z".repeat(43)}" > "$dir/entry-$id"` }, error: KeychainNotSavedError },
    { readBack: "is refused", answers: { find: "exit 51" }, error: KeychainRefusedError },
  ])("discards the new entry when the read-back $readBack", async ({ answers, error }) => {
    const first = await setUp("darwin").store.replace(signIn());
    const { store } = setUp("darwin", answers);

    const failure = await failureOf(store.replace(signIn({ verifier: otherVerifier })));

    expect(failure).toBeInstanceOf(error);
    expect(everythingIn(failure)).not.toContain(otherVerifier);
    expect(entries()).toEqual([`entry-${first.id}`]);
    await expect(store.read()).resolves.toEqual(first);
  });

  it("reports a hung save within three seconds and discards the new entry", async () => {
    const { store } = setUp("darwin", { find: hang });
    const started = performance.now();

    await expect(store.replace(signIn())).rejects.toBeInstanceOf(KeychainTimeoutError);

    expect(performance.now() - started).toBeLessThan(3000);
    await expect.poll(entries).toEqual([]);
  }, 10_000);

  it("reports a hung save within three seconds when the discarding hangs too", async () => {
    const { fake, store } = setUp("darwin", { find: hang, remove: hang });
    const started = performance.now();

    await expect(store.replace(signIn())).rejects.toBeInstanceOf(KeychainTimeoutError);

    expect(performance.now() - started).toBeLessThan(3000);
    expect(fake.calls().at(-1)).toContain("delete-generic-password");
  }, 10_000);

  it("does not move a keychain-kept verifier into the file", async () => {
    const { store } = setUp("darwin");
    const saved = await store.replace(signIn());

    const failure = await failureOf(store.update({ ...saved, verifier: { keptIn: "file", value: verifier } }));

    expect(failure).toBeInstanceOf(UnsavedJiraLoginError);
    expect(failure.message).toContain("move the verifier");
    expect(everythingIn(failure)).not.toContain(verifier);
    expect(readFileSync(store.path(), "utf8")).not.toContain(verifier);
  });

  it("does not write a login from before a later sign-in", async () => {
    const { fake, store } = setUp("darwin");
    const earlier = await store.replace(signIn());
    const later = await store.replace(signIn({ verifier: otherVerifier }));
    const calls = fake.calls().length;

    const failure = await failureOf(store.update({ ...earlier, generation: 5 }));

    expect(failure).toBeInstanceOf(UnsavedJiraLoginError);
    expect(failure.message).toContain("another sign-in");
    await expect(store.read()).resolves.toEqual(later);
    expect(fake.calls()).toHaveLength(calls);
  });

  it("does not bring back a login after signing out", async () => {
    const { store } = setUp("linux");
    const saved = await store.replace(signIn());
    await store.remove();

    const failure = await failureOf(store.update(saved));

    expect(failure).toBeInstanceOf(UnsavedJiraLoginError);
    expect(failure.message).toContain("nobody is signed in");
    expect(readdirSync(dirname(store.path()))).toEqual([]);
  });

  it("writes a change that keeps the generation", async () => {
    const { store } = setUp("darwin");
    const saved = await store.replace(signIn());

    await store.update({ ...saved, retryAt: "2027-01-02T09:05:00.000Z" });

    await expect(store.read()).resolves.toEqual({ ...saved, retryAt: "2027-01-02T09:05:00.000Z" });
  });

  it("saves nothing for a login that does not fit the format", async () => {
    const { fake, store } = setUp("darwin");

    const failure = await failureOf(store.replace(signIn({ verifier: "secret-but-short" })));

    expect(failure).toBeInstanceOf(UnsavedJiraLoginError);
    expect(everythingIn(failure)).not.toContain("secret-but-short");
    expect(fake.calls()).toEqual([]);
  });

  it("does not write a changed login that does not fit the format", async () => {
    const { store } = setUp("linux");
    const saved = await store.replace(signIn());

    await expect(store.update({ ...saved, generation: 0 })).rejects.toBeInstanceOf(UnsavedJiraLoginError);

    await expect(store.read()).resolves.toEqual(saved);
  });

  it.each([
    { damage: "is not JSON", text: `{"login":"leaky-secret` },
    { damage: "is not a login", text: `{"version":1,"login":"leaky-secret","verifier":"leaky-secret"}` },
  ])("names a file that $damage, leaves it, and quotes nothing from it", async ({ text }) => {
    const { store } = setUp("darwin");
    mkdirSync(dirname(store.path()), { recursive: true });
    writeFileSync(store.path(), text);

    for (const operation of [() => store.read(), () => store.replace(signIn()), () => store.remove()]) {
      const failure = await failureOf(operation());

      expect(failure).toBeInstanceOf(DamagedJiraLoginError);
      expect(failure.message).toContain(store.path());
      expect(everythingIn(failure)).not.toContain("leaky");
    }
    expect(readFileSync(store.path(), "utf8")).toBe(text);
  });

  it("names a file that cannot be read", async () => {
    const { store } = setUp("linux");
    mkdirSync(store.path(), { recursive: true });

    await expect(store.read()).rejects.toBeInstanceOf(UnreadableJiraLoginError);
  });

  it("never falls back to a file for a login whose verifier is in a keychain", async () => {
    const saved = await setUp("darwin").store.replace(signIn());
    const { store } = setUp("linux");

    await expect(store.verifier(saved)).rejects.toBeInstanceOf(NoKeychainForJiraLoginError);
  });

  it("names a keychain that has no entry for the login", async () => {
    const { store } = setUp("darwin");
    const saved = await store.replace(signIn());
    rmSync(join(directory, `entry-${saved.id}`));

    await expect(store.verifier(saved)).rejects.toBeInstanceOf(MissingJiraVerifierError);
  });

  it("removes the file and the keychain entry, and does nothing the second time", async () => {
    const { fake, store } = setUp("darwin");
    const saved = await store.replace(signIn());

    await store.remove();
    const calls = fake.calls().length;
    await store.remove();

    await expect(store.read()).resolves.toBeUndefined();
    expect(fake.entry(saved.id)).toBeUndefined();
    expect(fake.calls()).toHaveLength(calls);
  });

  it("removes what cut-short saves left beside the login, and nothing else", async () => {
    const { store } = setUp("linux");
    const folder = dirname(store.path());
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, ".0123456789ab.tmp"), "a whole login");
    writeFileSync(join(folder, ".0123456789.tmp"), "another file");

    await store.remove();

    expect(readdirSync(folder)).toEqual([".0123456789.tmp"]);
  });

  it("names the entry the keychain would not delete", async () => {
    const { store } = setUp("darwin", { remove: "exit 51" });
    const saved = await store.replace(signIn());

    const failure = await failureOf(store.remove());

    expect(failure).toBeInstanceOf(UnremovedJiraKeychainEntryError);
    expect(failure.message).toContain(`service flight-rules, account ${saved.id}`);
    expect(failure.message).toContain("refused access");
    await expect(store.read()).resolves.toBeUndefined();
  });

  it("removes a login kept wholly in the file", async () => {
    const { store } = setUp("linux");
    await store.replace(signIn());

    await store.remove();

    await expect(store.read()).resolves.toBeUndefined();
  });

  it("removes the file and reports the entry it cannot reach without a keychain", async () => {
    await setUp("darwin").store.replace(signIn());
    const { store } = setUp("linux");

    await expect(store.remove()).rejects.toBeInstanceOf(UnremovedJiraKeychainEntryError);

    await expect(store.read()).resolves.toBeUndefined();
  });
});
