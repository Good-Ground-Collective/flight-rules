import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FlightRulesHome } from "../../../shared/flight-rules-home/flight-rules-home.js";
import { RepositoryLeaseBusyError, RepositoryLeaseLocationError } from "../repository-lease-errors.js";
import { RepositoryLeaseStore } from "../repository-lease-store.js";
import { RepositoryLeaseSchema, repositoryLeaseMaxLifetimeMs, type LeaseHolder, type LeaseKey } from "../repository-lease.schema.js";

const directories: string[] = [];
const temporary = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-lease-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  vi.useRealTimers();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const repository = (): string => {
  const directory = temporary();
  execFileSync("git", ["init", "--quiet"], { cwd: directory });
  return directory;
};

const holder = (sessionId: string): LeaseHolder => ({ sessionId, harness: "claude-code", host: "host-a" });
const scope: LeaseKey = { kind: "scope", scope: "epic", id: "449" };
const minute = 60_000;
const leaseFolder = (cwd: string): string => join(cwd, ".git", "flight-rules", "leases");

describe("RepositoryLeaseStore", () => {
  it("creates a lease under the git common directory carrying v 1, the holder and no process id", () => {
    const cwd = repository();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00.000Z"));

    const result = new RepositoryLeaseStore().acquire(cwd, scope, holder("a"), 10 * minute);

    expect(result.acquired).toBe(true);
    const files = readdirSync(leaseFolder(cwd));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^scope-[0-9a-f]{32}\.json$/);
    const stored = RepositoryLeaseSchema.parse(JSON.parse(readFileSync(join(leaseFolder(cwd), files[0] ?? ""), "utf-8")));
    expect(stored).toEqual({
      v: 1,
      kind: "scope",
      scope: "epic",
      id: "449",
      holder: holder("a"),
      acquiredAt: "2026-12-10T10:00:00.000Z",
      renewedAt: "2026-12-10T10:00:00.000Z",
      expiresAt: "2026-12-10T10:10:00.000Z",
    });
    expect(JSON.stringify(stored)).not.toMatch(/pid/i);
  });

  it("keeps the checkout lease in checkout.json and leaves no temp or guard files behind", () => {
    const cwd = repository();
    new RepositoryLeaseStore().acquire(cwd, { kind: "checkout" }, holder("a"), 2 * minute);
    expect(readdirSync(leaseFolder(cwd))).toEqual(["checkout.json"]);
  });

  it("refuses a second holder while the lease is live and returns the holder's lease", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    const result = store.acquire(cwd, scope, holder("b"), 10 * minute);

    expect(result.acquired).toBe(false);
    expect(result.lease.holder).toEqual(holder("a"));
  });

  it("treats a different harness or host as a different holder", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    expect(store.acquire(cwd, scope, { ...holder("a"), harness: "codex" }, minute).acquired).toBe(false);
    expect(store.acquire(cwd, scope, { ...holder("a"), host: "host-b" }, minute).acquired).toBe(false);
  });

  it("renews for the same holder on acquire, keeping acquiredAt", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    const again = store.acquire(cwd, scope, holder("a"), 10 * minute);

    expect(again.acquired).toBe(true);
    expect(again.lease.acquiredAt).toBe("2026-12-10T10:00:00.000Z");
    expect(again.lease.expiresAt).toBe("2026-12-10T10:15:00.000Z");
  });

  it("shares one lease between the main checkout and a linked worktree", () => {
    const cwd = repository();
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "root"], { cwd });
    const worktree = join(temporary(), "wt");
    execFileSync("git", ["worktree", "add", "-q", "-b", "scratch", worktree], { cwd });
    const store = new RepositoryLeaseStore();

    store.acquire(worktree, scope, holder("a"), 10 * minute);

    expect(store.acquire(cwd, scope, holder("b"), minute).acquired).toBe(false);
    expect(store.read(cwd, scope)?.holder).toEqual(holder("a"));
  });

  it("lets another holder take over an expired lease", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    vi.setSystemTime(new Date("2026-12-10T10:10:01Z"));
    const result = store.acquire(cwd, scope, holder("b"), 10 * minute);

    expect(result.acquired).toBe(true);
    expect(store.read(cwd, scope)?.holder).toEqual(holder("b"));
    expect(readdirSync(leaseFolder(cwd))).toHaveLength(1);
  });

  it("takes over an unreadable lease file", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), 10 * minute);
    const file = join(leaseFolder(cwd), readdirSync(leaseFolder(cwd))[0] ?? "");
    writeFileSync(file, "{not json");

    expect(store.acquire(cwd, scope, holder("b"), minute).acquired).toBe(true);
  });

  it("never treats a lease expiring more than 24 hours ahead as live", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), 10 * minute);
    const file = join(leaseFolder(cwd), readdirSync(leaseFolder(cwd))[0] ?? "");
    const stored = RepositoryLeaseSchema.parse(JSON.parse(readFileSync(file, "utf-8")));
    writeFileSync(file, JSON.stringify({ ...stored, expiresAt: new Date(Date.now() + repositoryLeaseMaxLifetimeMs + 5 * minute).toISOString() }));

    expect(store.acquire(cwd, scope, holder("b"), minute).acquired).toBe(true);
  });

  it("lets exactly one of two sessions win an expired lease: the second finds the first's live lease", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    store.acquire(cwd, scope, holder("a"), minute);
    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));

    const first = store.acquire(cwd, scope, holder("b"), 10 * minute);
    const second = store.acquire(cwd, scope, holder("c"), 10 * minute);

    expect([first.acquired, second.acquired]).toEqual([true, false]);
    expect(second.lease.holder).toEqual(holder("b"));
  });

  it("does not take over while another session holds the take-over guard", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore({ guardAttempts: 3, guardPauseMs: 1 });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    store.acquire(cwd, scope, holder("a"), minute);
    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    const file = join(leaseFolder(cwd), readdirSync(leaseFolder(cwd))[0] ?? "");
    writeFileSync(`${file}.break`, "");

    expect(() => store.acquire(cwd, scope, holder("b"), minute)).toThrow(RepositoryLeaseBusyError);
    expect(store.read(cwd, scope)?.holder).toEqual(holder("a"));
  });

  it("breaks a take-over guard left behind by a session that died", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore({ guardStaleMs: 1, guardPauseMs: 1 });
    store.acquire(cwd, scope, holder("a"), minute);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.now() + 10 * minute));
    const file = join(leaseFolder(cwd), readdirSync(leaseFolder(cwd))[0] ?? "");
    writeFileSync(`${file}.break`, "");
    vi.setSystemTime(new Date(Date.now() + minute));

    expect(store.acquire(cwd, scope, holder("b"), minute).acquired).toBe(true);
    expect(existsSync(`${file}.break`)).toBe(false);
  });

  it("leaves a fresh guard in place when the stale guard it observed was replaced before removal", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore({ guardStaleMs: 1000, guardAttempts: 3, guardPauseMs: 1 });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    store.acquire(cwd, scope, holder("a"), minute);
    vi.setSystemTime(new Date("2026-12-10T10:05:00Z"));
    const file = join(leaseFolder(cwd), readdirSync(leaseFolder(cwd))[0] ?? "");
    const guard = `${file}.break`;
    writeFileSync(guard, "stale-token");
    const longAgo = new Date("2026-12-10T09:00:00Z");
    utimesSync(guard, longAgo, longAgo);
    const internals = store as unknown as { readText: (path: string) => string | undefined };
    const original = internals.readText.bind(store);
    let guardReads = 0;
    vi.spyOn(internals, "readText").mockImplementation((path: string) => {
      if (path !== guard) return original(path);
      guardReads += 1;
      if (guardReads === 2) writeFileSync(guard, "fresh-token");
      return original(path);
    });

    expect(() => store.acquire(cwd, scope, holder("b"), minute)).toThrow(RepositoryLeaseBusyError);
    expect(readFileSync(guard, "utf-8")).toBe("fresh-token");
  });

  it("does not delete the successor's guard when its own guard was taken over", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), minute);
    const file = join(leaseFolder(cwd), readdirSync(leaseFolder(cwd))[0] ?? "");
    const guard = `${file}.break`;
    const internals = store as unknown as { readText: (path: string) => string | undefined };
    const original = internals.readText.bind(store);
    vi.spyOn(internals, "readText").mockImplementation((path: string) => {
      if (path === file) writeFileSync(guard, "successor-token");
      return original(path);
    });

    expect(store.release(cwd, scope, holder("a"))).toBe(true);
    expect(readFileSync(guard, "utf-8")).toBe("successor-token");
  });

  it("renews only for the holder", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    store.acquire(cwd, scope, holder("a"), 10 * minute);
    vi.setSystemTime(new Date("2026-12-10T10:02:00Z"));

    expect(store.renew(cwd, scope, holder("b"), 10 * minute)).toBeUndefined();
    expect(store.renew(cwd, scope, holder("a"), 10 * minute)?.expiresAt).toBe("2026-12-10T10:12:00.000Z");
    expect(store.read(cwd, scope)?.renewedAt).toBe("2026-12-10T10:02:00.000Z");
  });

  it("renews nothing when no lease exists", () => {
    expect(new RepositoryLeaseStore().renew(repository(), scope, holder("a"), minute)).toBeUndefined();
  });

  it("releases for the holder, and a release by anyone else is a no-op", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    expect(store.release(cwd, scope, holder("b"))).toBe(false);
    expect(store.read(cwd, scope)?.holder).toEqual(holder("a"));
    expect(store.release(cwd, scope, holder("a"))).toBe(true);
    expect(store.read(cwd, scope)).toBeUndefined();
    expect(store.acquire(cwd, scope, holder("b"), minute).acquired).toBe(true);
  });

  it("keeps scopes apart", () => {
    const cwd = repository();
    const store = new RepositoryLeaseStore();
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    expect(store.acquire(cwd, { kind: "scope", scope: "initiative", id: "449" }, holder("b"), minute).acquired).toBe(true);
    expect(store.acquire(cwd, { kind: "scope", scope: "epic", id: "450" }, holder("b"), minute).acquired).toBe(true);
    expect(store.acquire(cwd, { kind: "checkout" }, holder("b"), minute).acquired).toBe(true);
  });

  it("fails outside a git repository", () => {
    expect(() => new RepositoryLeaseStore().acquire(temporary(), scope, holder("a"), minute)).toThrow(RepositoryLeaseLocationError);
  });
});

describe("RepositoryLeaseStore scope leases in the flight-rules home", () => {
  const tracked: LeaseKey = { kind: "scope", trackerIdentity: "github:acme/widgets", scope: "epic", id: "449" };
  const homeStore = (): { store: RepositoryLeaseStore; home: string } => {
    const home = temporary();
    return { home, store: new RepositoryLeaseStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: home } }) }) };
  };
  const homeFiles = (home: string): string[] => readdirSync(join(home, "leases")).filter((name) => /^scope-[0-9a-f]{32}\.json$/.test(name));

  it("keeps the lease in the home directory, keyed by tracker, scope and id, from a directory outside any repository", () => {
    const { store, home } = homeStore();

    expect(store.acquire(undefined, tracked, holder("a"), 10 * minute).acquired).toBe(true);
    expect(store.acquire(temporary(), { ...tracked, trackerIdentity: "github:acme/other" }, holder("b"), 10 * minute).acquired).toBe(true);

    expect(homeFiles(home)).toHaveLength(2);
    expect(store.acquire(undefined, tracked, holder("b"), 10 * minute).acquired).toBe(false);
    expect(store.read(undefined, tracked)).toMatchObject({ trackerIdentity: "github:acme/widgets", scope: "epic", id: "449", holder: holder("a") });
  });

  it("is shared by every checkout, since it does not live in a git directory", () => {
    const { store } = homeStore();
    const first = repository();
    const second = repository();
    store.acquire(first, tracked, holder("a"), 10 * minute);

    expect(existsSync(leaseFolder(first))).toBe(false);
    expect(store.acquire(second, tracked, holder("b"), 10 * minute).acquired).toBe(false);
    expect(store.release(second, tracked, holder("a"))).toBe(true);
  });

  it("lists the home's scope leases with a repository's earlier ones, and without a repository", () => {
    const { store } = homeStore();
    const cwd = repository();
    store.acquire(cwd, tracked, holder("a"), 10 * minute);
    store.acquire(cwd, scope, holder("a"), 10 * minute);

    expect(store.listScopes(cwd).map((lease) => lease.trackerIdentity)).toEqual(["github:acme/widgets", undefined]);
    expect(store.listScopes(undefined)).toHaveLength(1);
  });

  describe("a scope lease that still lives in the git common directory", () => {
    it("refuses another holder while it is live, and is read as live", () => {
      const { store } = homeStore();
      const cwd = repository();
      store.acquire(cwd, scope, holder("a"), 10 * minute);

      expect(store.acquire(cwd, tracked, holder("b"), 10 * minute).acquired).toBe(false);
      expect(store.read(cwd, tracked)).toMatchObject({ holder: holder("a") });
      expect(store.read(cwd, tracked)?.expiresAt).toBe(store.read(cwd, scope)?.expiresAt);
      expect(Date.parse(store.read(cwd, tracked)?.expiresAt ?? "")).toBeGreaterThan(Date.now());
    });

    it("is renewed in place when it exists only there", () => {
      const { store, home } = homeStore();
      const cwd = repository();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-10T10:00:00.000Z"));
      store.acquire(cwd, scope, holder("a"), 10 * minute);

      vi.setSystemTime(new Date("2026-12-10T10:05:00.000Z"));
      const renewed = store.renew(cwd, tracked, holder("a"), 10 * minute);

      expect(renewed?.expiresAt).toBe("2026-12-10T10:15:00.000Z");
      expect(store.read(cwd, scope)?.expiresAt).toBe("2026-12-10T10:15:00.000Z");
      expect(existsSync(join(home, "leases"))).toBe(true);
      expect(homeFiles(home)).toEqual([]);
      expect(store.renew(cwd, tracked, holder("b"), 10 * minute)).toBeUndefined();
    });

    it("moves to the home directory when its holder acquires the scope again", () => {
      const { store, home } = homeStore();
      const cwd = repository();
      store.acquire(cwd, scope, holder("a"), 10 * minute);

      expect(store.acquire(cwd, tracked, holder("a"), 10 * minute).acquired).toBe(true);

      expect(readdirSync(leaseFolder(cwd))).toEqual([]);
      expect(homeFiles(home)).toHaveLength(1);
    });

    it("is taken over once expired", () => {
      const { store } = homeStore();
      const cwd = repository();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-10T10:00:00.000Z"));
      store.acquire(cwd, scope, holder("a"), 10 * minute);

      vi.setSystemTime(new Date("2026-12-10T10:11:00.000Z"));

      expect(store.acquire(cwd, tracked, holder("b"), 10 * minute).acquired).toBe(true);
    });

    it("is released along with the home lease, and only for its holder", () => {
      const { store, home } = homeStore();
      const cwd = repository();
      store.acquire(cwd, scope, holder("a"), 10 * minute);
      store.acquire(undefined, tracked, holder("a"), 10 * minute);

      expect(store.release(cwd, tracked, holder("b"))).toBe(false);
      expect(store.release(cwd, tracked, holder("a"))).toBe(true);

      expect(readdirSync(leaseFolder(cwd))).toEqual([]);
      expect(homeFiles(home)).toEqual([]);
    });
  });
});
