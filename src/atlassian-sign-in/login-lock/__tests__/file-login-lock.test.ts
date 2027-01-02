import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FileLoginLock } from "../file-login-lock.js";
import { LoginLockBusyError, LoginLockUnavailableError } from "../login-lock-errors.js";
import { WatchedLockFile } from "../watched-lock-file.js";

const timing = { refreshMs: 50, confirmMs: 300, staleMs: 1500, pollMs: 20 };
const hourMs = 3_600_000;

describe("FileLoginLock", () => {
  let bundles: string;
  let holderScript: string;
  let directory: string;
  let loginPath: string;
  let lockPath: string;
  let children: ChildProcess[];

  beforeAll(async () => {
    bundles = mkdtempSync(join(tmpdir(), "fr-login-lock-script-"));
    const entry = join(bundles, "holder.ts");
    const source = fileURLToPath(new URL("../file-login-lock.ts", import.meta.url));
    holderScript = join(bundles, "holder.mjs");
    writeFileSync(
      entry,
      `import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { FileLoginLock } from ${JSON.stringify(source)};
const [loginPath, log, holdMs] = process.argv.slice(2);
const lock = new FileLoginLock({ loginPath, ...${JSON.stringify(timing)} });
await lock.exclusive({
  waitMs: 20000,
  action: async () => {
    appendFileSync(log, "in " + process.pid + "\\n");
    await delay(Number(holdMs));
    appendFileSync(log, "out " + process.pid + "\\n");
  },
});
`,
    );
    await build({ entryPoints: [entry], outfile: holderScript, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
  });
  afterAll(() => {
    rmSync(bundles, { recursive: true, force: true });
  });

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "fr-login-lock-"));
    loginPath = join(directory, "auth", "jira.json");
    lockPath = `${loginPath}.lock`;
    children = [];
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const child of children) child.kill("SIGKILL");
    rmSync(directory, { recursive: true, force: true });
  });

  const newLock = (): FileLoginLock => new FileLoginLock({ loginPath, ...timing });
  const take = (waitMs: number): Promise<string> =>
    newLock().exclusive({ waitMs, action: () => Promise.resolve("taken") });
  const leave = (path: string, datedMs: number): void => {
    mkdirSync(join(directory, "auth"), { recursive: true });
    writeFileSync(path, "a-dead-holder");
    const date = new Date(Date.now() + datedMs);
    utimesSync(path, date, date);
  };
  const guardPath = (number: number): string => {
    const lock = new WatchedLockFile({ path: lockPath, ...timing });
    return lock.breakGuardPath(lock.observe()?.mark ?? "", number);
  };
  /** Runs `meanwhile` once, just after a waiter has looked at a guard and before it acts on what it saw. */
  const afterLookingAt = (path: () => string, meanwhile: () => void): void => {
    const observe = WatchedLockFile.prototype.observe;
    let done = false;
    vi.spyOn(WatchedLockFile.prototype, "observe").mockImplementation(function (this: WatchedLockFile) {
      const seen = observe.call(this);
      if (!done && this["path"] === path() && (seen === undefined || seen.abandoned)) {
        done = true;
        meanwhile();
      }
      return seen;
    });
  };
  const holder = (log: string, holdMs: number): ChildProcess => {
    const child = spawn(process.execPath, [holderScript, loginPath, log, String(holdMs)], { env: {}, stdio: "ignore" });
    children.push(child);
    return child;
  };
  /** Advances the wall clock and the monotonic clock together, as a machine's sleep does. */
  const sleepForAnHour = (): void => {
    const wallNow = Date.now.bind(Date);
    const monotonicNow = performance.now.bind(performance);
    vi.spyOn(Date, "now").mockImplementation(() => wallNow() + hourMs);
    vi.spyOn(performance, "now").mockImplementation(() => monotonicNow() + hourMs);
  };
  const whileHeld = async (check: (stillHeld: () => boolean) => Promise<void>): Promise<void> =>
    newLock().exclusive({ waitMs: 1000, action: (lock) => check(() => lock.stillHeld()) });

  it("gives the action's result and removes the lock", async () => {
    await expect(take(0)).resolves.toBe("taken");

    expect(existsSync(lockPath)).toBe(false);
  });

  it("releases the lock when the action fails", async () => {
    const failing = newLock().exclusive({ waitMs: 0, action: () => Promise.reject(new Error("no")) });

    await expect(failing).rejects.toThrow("no");

    expect(existsSync(lockPath)).toBe(false);
  });

  it("makes another caller wait past an await, then gives up as busy", async () => {
    await whileHeld(async () => {
      await expect(take(100)).rejects.toBeInstanceOf(LoginLockBusyError);
    });
  });

  it("ends the wait with what whileBusy finds, without running the action", async () => {
    const action = vi.fn(() => Promise.resolve("acted"));
    const found = [undefined, "found"];

    await whileHeld(async () => {
      const result = await newLock().exclusive({ waitMs: 1000, action, whileBusy: () => Promise.resolve(found.shift()) });

      expect(result).toBe("found");
    });

    expect(action).not.toHaveBeenCalled();
  });

  it("lets one process in at a time", async () => {
    const log = join(directory, "log");

    const exits = Array.from({ length: 6 }, () => new Promise((resolve) => holder(log, 40).on("exit", resolve)));

    await expect(Promise.all(exits)).resolves.toEqual([0, 0, 0, 0, 0, 0]);
    const lines = readFileSync(log, "utf8").trim().split("\n");
    expect(lines).toHaveLength(12);
    for (let turn = 0; turn < lines.length; turn += 2) {
      expect(lines[turn + 1]).toBe(lines[turn]?.replace("in", "out"));
    }
  }, 20_000);

  it("gets past a holder that was killed", async () => {
    const log = join(directory, "log");
    const child = holder(log, 60_000);
    await expect.poll(() => existsSync(log), { timeout: 10_000 }).toBe(true);
    await new Promise((resolve) => child.on("exit", resolve).kill("SIGKILL"));

    expect(existsSync(lockPath)).toBe(true);
    await expect(take(10_000)).resolves.toBe("taken");
  }, 20_000);

  it.each([
    { dated: "an hour ago", offsetMs: -hourMs },
    { dated: "an hour ahead", offsetMs: hourMs },
  ])("gets past a dead lock dated $dated within a wait shorter than the stale time", async ({ offsetMs }) => {
    leave(lockPath, offsetMs);

    await expect(take(1000)).resolves.toBe("taken");
  });

  it("watches a dead lock with a recent date for the whole stale time", async () => {
    leave(lockPath, 0);

    await expect(take(600)).rejects.toBeInstanceOf(LoginLockBusyError);
    await expect(take(4000)).resolves.toBe("taken");
  }, 10_000);

  it("keeps a live holder's lock when the wall clock leaps forward", async () => {
    await whileHeld(async (stillHeld) => {
      const realNow = Date.now.bind(Date);
      vi.spyOn(Date, "now").mockImplementation(() => realNow() + hourMs);

      await expect(take(900)).rejects.toBeInstanceOf(LoginLockBusyError);
      expect(stillHeld()).toBe(true);
    });
  });

  it("does not count a sleep as time watched, so a live holder can refresh after it", async () => {
    leave(lockPath, 0);
    let refresh: NodeJS.Timeout | undefined;
    let wokenAt: number | undefined;
    const whileBusy = (): Promise<string | undefined> => {
      if (wokenAt === undefined) {
        sleepForAnHour();
        wokenAt = performance.now();
        refresh = setInterval(() => utimesSync(lockPath, new Date(Date.now()), new Date(Date.now())), 50);
      }
      return Promise.resolve(performance.now() - wokenAt > 900 ? "still held" : undefined);
    };

    const result = await newLock()
      .exclusive({ waitMs: 2 * hourMs, action: () => Promise.resolve("broken"), whileBusy })
      .finally(() => clearInterval(refresh));

    expect(result).toBe("still held");
  });

  it("breaks a dead lock after a sleep, once it has been watched again", async () => {
    leave(lockPath, 0);
    let wokenAt: number | undefined;
    const whileBusy = (): Promise<undefined> => {
      if (wokenAt === undefined) {
        sleepForAnHour();
        wokenAt = performance.now();
      }
      return Promise.resolve(undefined);
    };

    await newLock().exclusive({ waitMs: 2 * hourMs, action: () => Promise.resolve(), whileBusy });

    expect(performance.now() - (wokenAt ?? Infinity)).toBeGreaterThanOrEqual(timing.confirmMs);
  });

  it("breaks a dead lock while whileBusy takes a little time between tries", async () => {
    leave(lockPath, -hourMs);
    const whileBusy = (): Promise<undefined> => delay(60, undefined);

    await expect(newLock().exclusive({ waitMs: 3000, action: () => Promise.resolve("taken"), whileBusy })).resolves.toBe(
      "taken",
    );
  });

  it.each([
    { content: "a dead holder's token", text: "a-dead-holder" },
    { content: "nothing", text: "" },
    { content: "text that is no file name", text: "../../a\nb\0" },
  ])("gets past a dead lock holding $content", async ({ text }) => {
    leave(lockPath, -hourMs);
    writeFileSync(lockPath, text);

    await expect(take(2000)).resolves.toBe("taken");
    expect(readdirSync(join(directory, "auth"))).toEqual([]);
  });

  it("gets past dead break guards together with a dead lock, and leaves none", async () => {
    leave(lockPath, -hourMs);
    leave(guardPath(0), hourMs);
    leave(guardPath(1), -hourMs);

    await expect(take(1000)).resolves.toBe("taken");
    expect(readdirSync(join(directory, "auth"))).toEqual([]);
  });

  it("leaves the guard another waiter made after it judged the old one dead", async () => {
    leave(lockPath, -hourMs);
    leave(guardPath(0), -hourMs);
    const [first, second] = [guardPath(0), guardPath(1)];
    afterLookingAt(() => first, () => writeFileSync(second, "the-second-waiter"));
    const action = vi.fn(() => Promise.resolve());

    await expect(newLock().exclusive({ waitMs: 900, action })).rejects.toBeInstanceOf(LoginLockBusyError);

    expect(action).not.toHaveBeenCalled();
    expect(readFileSync(second, "utf8")).toBe("the-second-waiter");
    expect(readFileSync(lockPath, "utf8")).toBe("a-dead-holder");
  });

  it("removes no lock or guard made after another waiter finished the break", async () => {
    leave(lockPath, -hourMs);
    leave(guardPath(0), -hourMs);
    const [first, second] = [guardPath(0), guardPath(1)];
    afterLookingAt(
      () => second,
      () => {
        rmSync(first);
        rmSync(lockPath);
        writeFileSync(lockPath, "the-second-waiter");
        writeFileSync(first, "a-late-waiter");
      },
    );
    const action = vi.fn(() => Promise.resolve());

    await expect(newLock().exclusive({ waitMs: 900, action })).rejects.toBeInstanceOf(LoginLockBusyError);

    expect(action).not.toHaveBeenCalled();
    expect(readFileSync(lockPath, "utf8")).toBe("the-second-waiter");
    expect(readFileSync(first, "utf8")).toBe("a-late-waiter");
  });

  it("lets one process in at a time, starting from a dead lock and a dead guard", async () => {
    const log = join(directory, "log");
    leave(lockPath, -hourMs);
    leave(guardPath(0), -hourMs);

    const exits = Array.from({ length: 6 }, () => new Promise((resolve) => holder(log, 40).on("exit", resolve)));

    await expect(Promise.all(exits)).resolves.toEqual([0, 0, 0, 0, 0, 0]);
    const lines = readFileSync(log, "utf8").trim().split("\n");
    expect(lines).toHaveLength(12);
    for (let turn = 0; turn < lines.length; turn += 2) {
      expect(lines[turn + 1]).toBe(lines[turn]?.replace("in", "out"));
    }
    expect(readdirSync(join(directory, "auth"))).toEqual([]);
  }, 20_000);

  it("tells a holder whose lock was taken over, and leaves the new holder's lock", async () => {
    await whileHeld(async (stillHeld) => {
      writeFileSync(lockPath, "the-new-holder");

      expect(stillHeld()).toBe(false);
    });

    expect(readFileSync(lockPath, "utf8")).toBe("the-new-holder");
  });

  it.skipIf(process.getuid?.() === 0)("says the lock cannot be made in a folder that cannot be written", async () => {
    mkdirSync(join(directory, "auth"));
    chmodSync(join(directory, "auth"), 0o500);

    const outcome = take(1000);

    await expect(outcome).rejects.toBeInstanceOf(LoginLockUnavailableError);
    await expect(outcome).rejects.toThrow("EACCES");
    chmodSync(join(directory, "auth"), 0o700);
  });

  it("says the lock cannot be made when its folder cannot be", async () => {
    writeFileSync(join(directory, "auth"), "a file, not a folder");

    await expect(take(1000)).rejects.toBeInstanceOf(LoginLockUnavailableError);
  });

  it("refuses timings that would break a live holder's lock", () => {
    expect(() => new FileLoginLock({ loginPath, refreshMs: 1000, confirmMs: 1500 })).toThrow("several refreshes");
  });

  it("refuses tries too far apart for a lock to stay watched", () => {
    expect(() => new FileLoginLock({ loginPath, pollMs: 2000 })).toThrow("close enough together");
  });
});
