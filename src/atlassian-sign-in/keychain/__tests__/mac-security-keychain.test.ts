import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { build } from "esbuild";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DamagedKeychainEntryError,
  InvalidKeychainValueError,
  KeychainCommandError,
  KeychainLockedError,
  KeychainNotSavedError,
  KeychainRefusedError,
  KeychainTimeoutError,
} from "../keychain-errors.js";
import { MacSecurityKeychain } from "../mac-security-keychain.js";
import { installFakeSecurity, type FakeSecurityAnswers } from "./fake-security.js";

const id = "0b8f2f3e-6a1c-4d55-9a0f-2d7c1b9e4a11";
const verifier = "v".repeat(20) + "Z9_-".repeat(5) + "abc";
const hang = `echo $$ > "$dir/pid"; trap '' TERM; /bin/sleep 5 & wait`;

describe("MacSecurityKeychain", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "fr-keychain-"));
  });
  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const setUp = (answers: FakeSecurityAnswers = {}, timeoutMs = 2500) => {
    const fake = installFakeSecurity(directory, answers);
    const env = { HOME: directory };
    return { fake, keychain: new MacSecurityKeychain({ env, securityPath: fake.path, timeoutMs }) };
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

  it("saves through standard input and reads the entry back, with no secret in any argument", async () => {
    const { fake, keychain } = setUp();

    await keychain.save(id, verifier);

    expect(fake.input()).toEqual([`add-generic-password -U -s flight-rules -a ${id} -w fr1.${verifier}`]);
    expect(fake.calls()).toEqual(["-i", `find-generic-password -s flight-rules -a ${id} -w`]);
    expect(fake.entry(id)).toBe(`fr1.${verifier}`);
    await expect(keychain.read(id)).resolves.toBe(verifier);
  });

  it("reads a missing entry as undefined", async () => {
    await expect(setUp().keychain.read(id)).resolves.toBeUndefined();
  });

  it("deletes an entry, and succeeds again when there is none", async () => {
    const { fake, keychain } = setUp();
    fake.put(id, `fr1.${verifier}`);

    await keychain.delete(id);
    await keychain.delete(id);

    expect(fake.entry(id)).toBeUndefined();
    expect(fake.calls()).toHaveLength(2);
  });

  it.each([
    { status: 36, error: KeychainLockedError },
    { status: 51, error: KeychainRefusedError },
    { status: 2, error: KeychainCommandError },
  ])("names a read that ends with status $status", async ({ status, error }) => {
    const { keychain } = setUp({ find: `echo "fr1.${verifier}"; echo "${verifier}" >&2; exit ${status}` });

    const failure = await failureOf(keychain.read(id));

    expect(failure).toBeInstanceOf(error);
    expect(everythingIn(failure)).not.toContain(verifier);
  });

  it.each([
    { status: 36, error: KeychainLockedError },
    { status: 51, error: KeychainRefusedError },
  ])("names a save that ends with status $status", async ({ status, error }) => {
    const { keychain } = setUp({ add: `echo "$line"; echo "$line" >&2; exit ${status}` });

    const failure = await failureOf(keychain.save(id, verifier));

    expect(failure).toBeInstanceOf(error);
    expect(everythingIn(failure)).not.toContain(verifier);
  });

  it.each([
    { status: 36, error: KeychainLockedError },
    { status: 51, error: KeychainRefusedError },
  ])("names a delete that ends with status $status", async ({ status, error }) => {
    const { keychain } = setUp({ remove: `exit ${status}` });

    await expect(keychain.delete(id)).rejects.toBeInstanceOf(error);
  });

  it("does not take a successful exit as proof of a save", async () => {
    const { keychain } = setUp({ add: "exit 0" });

    const failure = await failureOf(keychain.save(id, verifier));

    expect(failure).toBeInstanceOf(KeychainNotSavedError);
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
    { part: "id", bad: "an id with a newline", givenId: `${id}\ndelete-keychain`, givenVerifier: verifier },
    { part: "verifier", bad: "a verifier with a quote", givenId: id, givenVerifier: `${verifier.slice(1)}"` },
    { part: "verifier", bad: "a verifier with a newline", givenId: id, givenVerifier: `${verifier}\nhelp` },
  ])("runs nothing for $bad", async ({ part, givenId, givenVerifier }) => {
    const { fake, keychain } = setUp();

    const failure = await failureOf(keychain.save(givenId, givenVerifier));

    expect(failure).toBeInstanceOf(InvalidKeychainValueError);
    expect(failure.message).toContain(part);
    expect(everythingIn(failure)).not.toContain(givenVerifier.slice(0, 20));
    expect(fake.calls()).toEqual([]);
  });

  it("names a security tool that cannot be run", async () => {
    const keychain = new MacSecurityKeychain({ env: {}, securityPath: join(directory, "absent") });

    await expect(keychain.read(id)).rejects.toThrow("could not be run (ENOENT)");
  });

  it("gives up on a hung save within three seconds and kills the tool", async () => {
    const { keychain } = setUp({ add: hang });
    const started = performance.now();

    const failure = await failureOf(keychain.save(id, verifier));

    expect(performance.now() - started).toBeLessThan(3000);
    expect(failure).toBeInstanceOf(KeychainTimeoutError);
    expect(everythingIn(failure)).not.toContain(verifier);
    const pid = Number(readFileSync(join(directory, "pid"), "utf8"));
    await expect.poll(() => isRunning(pid)).toBe(false);
  });

  it("counts the read-back against the save's one time limit", async () => {
    const { keychain } = setUp({ add: `/bin/sleep 0.6; printf '%s\\n' "$value" > "$dir/entry-$id"`, find: hang }, 1000);
    const started = performance.now();

    await expect(keychain.save(id, verifier)).rejects.toBeInstanceOf(KeychainTimeoutError);

    expect(performance.now() - started).toBeLessThan(1500);
  });

  it("lets its process end while something the hung tool started still holds the pipes", async () => {
    const { fake } = setUp({ find: hang });
    const entry = join(directory, "reader.ts");
    const script = join(directory, "reader.mjs");
    const source = fileURLToPath(new URL("../mac-security-keychain.ts", import.meta.url));
    writeFileSync(
      entry,
      `import { MacSecurityKeychain } from ${JSON.stringify(source)};
const keychain = new MacSecurityKeychain({ env: {}, securityPath: ${JSON.stringify(fake.path)}, timeoutMs: 200 });
keychain.read(${JSON.stringify(id)}).catch((error) => process.stdout.write(error.name));
`,
    );
    await build({ entryPoints: [entry], outfile: script, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
    const started = performance.now();

    const child = spawn(process.execPath, [script], { env: {}, stdio: ["ignore", "pipe", "ignore"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += String(chunk)));
    const status = await new Promise((resolve) => child.on("exit", resolve));

    expect(status).toBe(0);
    expect(output).toBe("KeychainTimeoutError");
    expect(performance.now() - started).toBeLessThan(3000);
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
