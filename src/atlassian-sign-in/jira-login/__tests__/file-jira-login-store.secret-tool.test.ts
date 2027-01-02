import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeSecretTool, type FakeSecretToolAnswers } from "../../keychain/__tests__/fake-secret-tool.js";
import { KeychainLockedError } from "../../keychain/keychain-errors.js";
import { signInWith, verifier } from "../../renewal/__tests__/saved-jira-login.js";
import { FileJiraLoginStore } from "../file-jira-login-store.js";
import {
  NoKeychainForJiraLoginError,
  UnremovedJiraKeychainEntryError,
  UnsavedJiraLoginError,
} from "../jira-login-errors.js";

const login = signInWith("https://sign-in.invalid", 60);
const hang = `trap '' TERM; /bin/sleep 5 & wait`;

describe("FileJiraLoginStore on Linux", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "fr-jira-linux-"));
  });
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const storeWith = (env: Record<string, string>) =>
    new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: join(directory, "state"), ...env }, platform: "linux" });
  const setUp = (answers: FakeSecretToolAnswers = {}) => {
    const fake = installFakeSecretTool(directory, answers);
    return { fake, store: storeWith({ PATH: directory, DBUS_SESSION_BUS_ADDRESS: "unix:path=/nowhere" }) };
  };
  const entries = (): string[] => readdirSync(directory).filter((name) => name.startsWith("entry-"));

  it("keeps the verifier in the keychain and out of the file", async () => {
    const { fake, store } = setUp();

    const saved = await store.replace(login);

    expect(saved.verifier).toEqual({ keptIn: "keychain" });
    expect(readFileSync(store.path(), "utf8")).not.toContain(verifier);
    expect(fake.entry(saved.id)).toBe(`fr1.${verifier}`);
    await expect(store.verifier(saved)).resolves.toBe(verifier);
  });

  it.each<{ title: string; answers: FakeSecretToolAnswers }>([
    { title: "refuses to store", answers: { store: "echo 'no service' >&2; exit 1" } },
    { title: "stores nothing", answers: { store: "exit 0" } },
    { title: "reads back another value", answers: { store: `printf 'fr1.%s' "${"z".repeat(43)}" > "$dir/entry-$id"` } },
    { title: "fails the read-back", answers: { lookup: "echo broken >&2; exit 1" } },
  ])("puts the verifier in the file when the keychain $title", async ({ answers }) => {
    const { store } = setUp(answers);

    const saved = await store.replace(login);

    expect(saved.verifier).toEqual({ keptIn: "file", value: verifier });
    await expect(store.read()).resolves.toEqual(saved);
    await expect.poll(entries).toEqual([]);
  });

  it("puts the verifier in the file when the keychain is locked", async () => {
    const { fake, store } = setUp();
    fake.lock();

    await expect(store.replace(login)).resolves.toMatchObject({ verifier: { keptIn: "file" } });
  });

  it("puts the verifier in the file within three seconds when the keychain hangs", async () => {
    const { store } = setUp({ store: hang, clear: hang });
    const started = performance.now();

    const saved = await store.replace(login);

    expect(performance.now() - started).toBeLessThan(3000);
    expect(saved.verifier.keptIn).toBe("file");
  }, 10_000);

  it.each([
    { title: "without secret-tool on PATH", env: (empty: string) => ({ PATH: empty, DBUS_SESSION_BUS_ADDRESS: "x" }) },
    { title: "without a session bus address", env: () => ({ PATH: "" }) },
    { title: "without a session bus address, with secret-tool on PATH", env: (_empty: string, fake: string) => ({ PATH: fake }) },
    {
      title: "with a blank session bus address",
      env: (_empty: string, fake: string) => ({ PATH: fake, DBUS_SESSION_BUS_ADDRESS: "  " }),
    },
  ])("puts the verifier in the file $title", async ({ env }) => {
    const fake = installFakeSecretTool(directory);
    const empty = join(directory, "empty");
    mkdirSync(empty);
    const store = storeWith(env(empty, fake.directory));

    const saved = await store.replace(login);

    expect(saved.verifier.keptIn).toBe("file");
    expect(fake.calls()).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)("fails, keeping the earlier login, when the file cannot be written", async () => {
    const { store } = setUp();
    const first = await store.replace(login);
    chmodSync(dirname(store.path()), 0o500);

    const failure = await store.replace(login).catch((error: unknown) => error);
    chmodSync(dirname(store.path()), 0o700);

    expect(failure).toBeInstanceOf(UnsavedJiraLoginError);
    await expect(store.read()).resolves.toEqual(first);
    expect(entries()).toEqual([`entry-${first.id}`]);
  });

  it("does not claim to sign out of a locked keychain's entry", async () => {
    const { fake, store } = setUp();
    const saved = await store.replace(login);
    fake.lock();

    await expect(store.verifier(saved)).rejects.toBeInstanceOf(KeychainLockedError);
    await expect(store.remove()).rejects.toBeInstanceOf(UnremovedJiraKeychainEntryError);

    expect(fake.entry(saved.id)).toBe(`fr1.${verifier}`);
  });

  it("says what a session with no keychain in reach can do", async () => {
    const saved = await setUp().store.replace(login);
    const elsewhere = storeWith({ PATH: directory });

    const read = await elsewhere.verifier(saved).catch((error: Error) => error);
    const removal = await elsewhere.remove().catch((error: Error) => error);

    expect(read).toBeInstanceOf(NoKeychainForJiraLoginError);
    expect(String(read)).toContain("none can be reached from here");
    expect(String(removal)).toContain(`\`secret-tool clear service flight-rules account ${saved.id}\``);
  });
});
