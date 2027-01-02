import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MailboxArtifactPublisher } from "../../artifact-publisher/artifact-publisher.js";
import { ArtifactIndexError } from "../../errors.js";
import { LocalAtomicFiles } from "../../../shared/atomic-files/local-atomic-files.js";
import { FileArtifactIndex } from "../artifact-index.js";

const roots: string[] = [];
const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-index-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const noWait = (): void => undefined;
const lockName = ".flight-rules-artifacts.json.lock";

/** Real files, plus a hook that fires the first time the index is read. */
class HookedFiles extends LocalAtomicFiles {
  onFirstIndexRead: () => void = noWait;
  readonly locks: string[] = [];
  onLockRead: () => void = noWait;

  override read(path: string): string | undefined {
    if (path.endsWith(".flight-rules-artifacts.json")) {
      const hook = this.onFirstIndexRead;
      this.onFirstIndexRead = noWait;
      hook();
    }
    const value = super.read(path);
    if (path.endsWith(lockName)) {
      const hook = this.onLockRead;
      this.onLockRead = noWait;
      hook();
    }
    return value;
  }

  override createExclusive(path: string, contents?: string): boolean {
    const created = super.createExclusive(path, contents);
    if (created) this.locks.push(path);
    return created;
  }
}

describe("FileArtifactIndex.exclusive", () => {
  it("releases the lock when the action throws", () => {
    const files = new HookedFiles();
    const index = new FileArtifactIndex({ files, sleep: noWait });
    const location = { root: temporaryRoot(), sessionId: "s1" };
    expect(() => index.exclusive(location, () => { throw new Error("boom"); })).toThrow("boom");
    expect(existsSync(files.locks[0] ?? "")).toBe(false);
    expect(index.exclusive(location, () => "ran")).toBe("ran");
  });

  it("fails with a named error naming the lock once the wait times out", () => {
    const index = new FileArtifactIndex({ sleep: noWait, timeoutMs: 50, retryMs: 10 });
    const location = { root: temporaryRoot(), sessionId: "s1" };
    let failure: unknown;
    index.exclusive(location, () => {
      try {
        index.exclusive(location, () => undefined);
      } catch (error) {
        failure = error;
      }
    });
    expect(failure).toBeInstanceOf(ArtifactIndexError);
    expect((failure as ArtifactIndexError).exitCode).toBe(3);
    expect((failure as Error).message).toContain(lockName);
    expect((failure as Error).message).toContain("Timed out");
  });

  it("recovers a stale lock left by a dead process", () => {
    const files = new HookedFiles();
    const index = new FileArtifactIndex({ files, sleep: noWait, staleMs: 1_000 });
    const location = { root: temporaryRoot(), sessionId: "s1" };
    index.exclusive(location, () => undefined);
    const lock = files.locks[0] ?? "";
    writeFileSync(lock, "");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    expect(index.exclusive(location, () => "recovered")).toBe("recovered");
    expect(existsSync(lock)).toBe(false);
  });
});

describe("FileArtifactIndex stale-lock recovery", () => {
  const staleLock = (files: HookedFiles, lock: string): void => {
    files.write(lock, "dead-holder");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
  };
  const lockPath = (root: string): string => join(root, "s1", ".flight-rules-artifacts.json.lock");

  it("does not remove a lock another contender freshly acquired after both saw the stale one", () => {
    const files = new HookedFiles();
    const root = temporaryRoot();
    const lock = lockPath(root);
    const events: string[] = [];
    const index = new FileArtifactIndex({
      files,
      staleMs: 1_000,
      sleep: () => {
        events.push(`sleep sees ${files.read(lock)}`);
        files.remove(lock);
      },
    });
    staleLock(files, lock);
    files.onLockRead = () => {
      files.remove(lock);
      files.createExclusive(lock, "contender");
    };
    expect(index.exclusive({ root, sessionId: "s1" }, () => { events.push("ran"); return 1; })).toBe(1);
    expect(events).toEqual(["sleep sees contender", "ran"]);
    expect(files.exists(lock)).toBe(false);
    expect(files.exists(`${lock}.break`)).toBe(false);
  });

  it("does not delete a newer holder's lock on release", () => {
    const files = new HookedFiles();
    const root = temporaryRoot();
    const lock = lockPath(root);
    const index = new FileArtifactIndex({ files, sleep: noWait });
    index.exclusive({ root, sessionId: "s1" }, () => {
      files.remove(lock);
      files.createExclusive(lock, "next-holder");
    });
    expect(files.read(lock)).toBe("next-holder");
  });

  it("removes a guard left stale by a dead process", () => {
    const files = new HookedFiles();
    const root = temporaryRoot();
    const lock = lockPath(root);
    const index = new FileArtifactIndex({ files, staleMs: 1_000, sleep: noWait });
    staleLock(files, lock);
    staleLock(files, `${lock}.break`);
    expect(index.exclusive({ root, sessionId: "s1" }, () => "ok")).toBe("ok");
  });
});

describe("concurrent publishers", () => {
  it("never loses an entry or reuses a version: a publisher that starts mid-publish cannot interleave", () => {
    const root = temporaryRoot();
    const source = join(root, "a.md");
    writeFileSync(source, "# A\n");
    const location = { root, sessionId: "s1" };

    const firstFiles = new HookedFiles();
    const first = new MailboxArtifactPublisher({ files: firstFiles, index: new FileArtifactIndex({ files: firstFiles, sleep: noWait }) });
    const second = new MailboxArtifactPublisher({ index: new FileArtifactIndex({ sleep: noWait, timeoutMs: 20, retryMs: 10 }) });
    const reader = new FileArtifactIndex({ sleep: noWait });

    const base = first.publish({ root, sessionId: "s1", path: source, title: "Base" });
    let secondOutcome: unknown;
    let secondOwn: { artifactId: string; version: number } | undefined;
    firstFiles.onFirstIndexRead = () => {
      // the second publisher starts after the first read the index and before it wrote
      try {
        secondOwn = second.publish({ root, sessionId: "s1", path: source, title: "Other" });
      } catch (error) {
        secondOutcome = error;
      }
    };
    const revised = first.publish({ root, sessionId: "s1", path: source, artifactId: base.artifactId });

    expect(secondOwn).toBeUndefined();
    expect(secondOutcome).toBeInstanceOf(ArtifactIndexError);
    expect(revised.version).toBe(2);

    const retried = second.publish({ root, sessionId: "s1", path: source, title: "Other" });
    const again = second.publish({ root, sessionId: "s1", path: source, artifactId: base.artifactId });
    expect(again.version).toBe(3);
    expect(reader.find({ ...location, artifactId: base.artifactId })?.version).toBe(3);
    expect(reader.find({ ...location, artifactId: retried.artifactId })?.title).toBe("Other");
  });
});
