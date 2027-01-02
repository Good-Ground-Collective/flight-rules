import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DamagedKeychainEntryError,
  InvalidKeychainValueError,
  KeychainCommandError,
  KeychainLockedError,
  KeychainNotSavedError,
  KeychainTimeoutError,
} from "../keychain-errors.js";
import { SecretToolKeychain } from "../secret-tool-keychain.js";
import { installFakeSecretTool, type FakeSecretToolAnswers } from "./fake-secret-tool.js";

const id = "0b8f2f3e-6a1c-4d55-9a0f-2d7c1b9e4a11";
const verifier = "v".repeat(20) + "Z9_-".repeat(5) + "abc";
const attributes = `service flight-rules account ${id}`;
const hang = `echo $$ > "$dir/pid"; trap '' TERM; /bin/sleep 5 & wait`;

describe("SecretToolKeychain", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "fr-secret-tool-"));
  });
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const setUp = (answers: FakeSecretToolAnswers = {}, timeoutMs = 2500) => {
    const fake = installFakeSecretTool(directory, answers);
    return { fake, keychain: new SecretToolKeychain({ env: {}, secretToolPath: fake.path, timeoutMs }) };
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

  it("saves through standard input without a newline and reads the entry back, with no secret in any argument", async () => {
    const { fake, keychain } = setUp();

    await keychain.save(id, verifier);

    expect(fake.input()).toBe(`fr1.${verifier}`);
    expect(fake.calls()).toEqual([`store --label=flight-rules Jira login ${attributes}`, `lookup ${attributes}`]);
    await expect(keychain.read(id)).resolves.toBe(verifier);
  });

  it("reads a missing entry as undefined, after looking for one", async () => {
    const { fake, keychain } = setUp();

    await expect(keychain.read(id)).resolves.toBeUndefined();

    expect(fake.calls()).toEqual([`lookup ${attributes}`, `search ${attributes}`]);
  });

  it("deletes an entry, and succeeds again when there is none", async () => {
    const { fake, keychain } = setUp();
    fake.put(id, `fr1.${verifier}`);

    await keychain.delete(id);
    await keychain.delete(id);

    expect(fake.entry(id)).toBeUndefined();
    expect(fake.calls()).toEqual([`clear ${attributes}`, `clear ${attributes}`, `search ${attributes}`]);
  });

  it.each([
    { operation: "read" as const, title: "does not report a locked entry as missing" },
    { operation: "delete" as const, title: "does not report a locked entry as deleted" },
  ])("$title", async ({ operation }) => {
    const { fake, keychain } = setUp();
    fake.put(id, `fr1.${verifier}`);
    fake.lock();

    const failure = await failureOf(keychain[operation](id));

    expect(failure).toBeInstanceOf(KeychainLockedError);
    expect(everythingIn(failure)).not.toContain(verifier);
    expect(fake.entry(id)).toBe(`fr1.${verifier}`);
  });

  it.each([
    { operation: "read", run: (keychain: SecretToolKeychain) => keychain.read(id), answers: "lookup" as const },
    { operation: "save", run: (keychain: SecretToolKeychain) => keychain.save(id, verifier), answers: "store" as const },
    { operation: "delete", run: (keychain: SecretToolKeychain) => keychain.delete(id), answers: "clear" as const },
  ])("fails a $operation that writes to standard error, without quoting it", async ({ run, answers }) => {
    const { keychain } = setUp({ [answers]: `echo "fr1.${verifier}"; echo "${verifier}" >&2; exit 1` });

    const failure = await failureOf(run(keychain));

    expect(failure).toBeInstanceOf(KeychainCommandError);
    expect(failure.message).toBe("The keychain could not be used: secret-tool ended with status 1.");
    expect(everythingIn(failure)).not.toContain(verifier);
  });

  it("does not take a search that fails as proof that there is no entry", async () => {
    const { keychain } = setUp({ search: "exit 2" });

    await expect(keychain.read(id)).rejects.toThrow("ended with status 2");
  });

  it.each([
    { title: "is not kept", store: "exit 0", error: KeychainNotSavedError },
    {
      title: "reads back differently",
      store: `printf 'fr1.%s' "${"z".repeat(43)}" > "$dir/entry-$id"`,
      error: KeychainNotSavedError,
    },
  ])("fails a save that $title", async ({ store, error }) => {
    const { keychain } = setUp({ store });

    const failure = await failureOf(keychain.save(id, verifier));

    expect(failure).toBeInstanceOf(error);
    expect(everythingIn(failure)).not.toContain(verifier);
  });

  it.each([
    { shape: "without the prefix", value: verifier },
    { shape: "with a short verifier", value: "fr1.short" },
  ])("refuses an entry $shape without quoting it", async ({ value }) => {
    const { fake, keychain } = setUp();
    fake.put(id, value);

    const failure = await failureOf(keychain.read(id));

    expect(failure).toBeInstanceOf(DamagedKeychainEntryError);
    expect(everythingIn(failure)).not.toContain(value);
  });

  it.each([
    { bad: "an id with a newline", givenId: `${id}\nclear`, givenVerifier: verifier },
    { bad: "a verifier with a newline", givenId: id, givenVerifier: `${verifier}\n` },
  ])("runs nothing for $bad", async ({ givenId, givenVerifier }) => {
    const { fake, keychain } = setUp();

    await expect(keychain.save(givenId, givenVerifier)).rejects.toBeInstanceOf(InvalidKeychainValueError);

    expect(fake.calls()).toEqual([]);
  });

  it("names a tool that cannot be run", async () => {
    const keychain = new SecretToolKeychain({ env: {}, secretToolPath: join(directory, "absent") });

    await expect(keychain.read(id)).rejects.toThrow("secret-tool could not be run (ENOENT)");
  });

  it("gives up on a hung save within three seconds and kills the tool", async () => {
    const { keychain } = setUp({ store: hang });
    const started = performance.now();

    const failure = await failureOf(keychain.save(id, verifier));

    expect(performance.now() - started).toBeLessThan(3000);
    expect(failure).toBeInstanceOf(KeychainTimeoutError);
    expect(everythingIn(failure)).not.toContain(verifier);
    const pid = Number(readFileSync(join(directory, "pid"), "utf8"));
    await expect.poll(() => isRunning(pid)).toBe(false);
  }, 10_000);

  it("counts the search against the read's one time limit", async () => {
    const { keychain } = setUp({ lookup: "/bin/sleep 0.6; exit 1", search: hang }, 1000);
    const started = performance.now();

    await expect(keychain.read(id)).rejects.toBeInstanceOf(KeychainTimeoutError);

    expect(performance.now() - started).toBeLessThan(1500);
  });
});

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
