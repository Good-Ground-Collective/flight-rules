import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import type * as FileSystem from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalAtomicFiles } from "../local-atomic-files.js";

const rename = vi.hoisted(() => ({ fails: false }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof FileSystem>();

  return {
    ...actual,
    renameSync: (from: string, to: string): void => {
      if (rename.fails) throw new Error("rename refused");

      actual.renameSync(from, to);
    },
  };
});

const files = new LocalAtomicFiles();
const roots: string[] = [];

const temporaryRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "flight-rules-atomic-"));
  roots.push(root);

  return root;
};

const mode = (path: string): number => statSync(path).mode & 0o777;

afterEach(() => {
  rename.fails = false;

  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("LocalAtomicFiles", () => {
  it("writes a file at mode 0600 in folders it makes at mode 0700", () => {
    const path = join(temporaryRoot(), "outer", "inner", "saved.json");

    files.write(path, "saved");

    expect(readFileSync(path, "utf-8")).toBe("saved");
    expect(mode(path)).toBe(0o600);
    expect(mode(dirname(path))).toBe(0o700);
    expect(mode(dirname(dirname(path)))).toBe(0o700);
  });

  it("leaves the old file and no temporary file when the rename of a write fails", () => {
    const root = temporaryRoot();
    const path = join(root, "saved.json");
    files.write(path, "old");

    rename.fails = true;

    expect(() => files.write(path, "new")).toThrow("rename refused");
    expect(readFileSync(path, "utf-8")).toBe("old");
    expect(readdirSync(root)).toEqual(["saved.json"]);
  });

  it("removes unfinished writes and leaves other files", () => {
    const root = temporaryRoot();
    const others = [".0123.tmp", "0123456789ab.tmp", "saved.json"];
    for (const name of [".0123456789ab.tmp", ...others]) writeFileSync(join(root, name), "");

    files.removeUnfinishedWrites(root);

    expect(readdirSync(root).sort()).toEqual(others);
  });

  it("creates a file exclusively, at mode 0600 in a folder at mode 0700", () => {
    const path = join(temporaryRoot(), "locks", "held.lock");

    expect(files.createExclusive(path, "first")).toBe(true);
    expect(files.createExclusive(path, "second")).toBe(false);

    expect(readFileSync(path, "utf-8")).toBe("first");
    expect(mode(path)).toBe(0o600);
    expect(mode(dirname(path))).toBe(0o700);
  });

  it("reads a missing file as undefined", () => {
    const path = join(temporaryRoot(), "missing.json");

    const contents = files.read(path);

    expect(contents).toBeUndefined();
  });

  it("does not throw when asked to remove unfinished writes from a missing folder", () => {
    const folder = join(temporaryRoot(), "missing");

    expect(() => files.removeUnfinishedWrites(folder)).not.toThrow();
  });

  it("gives no age for a missing path", () => {
    const path = join(temporaryRoot(), "missing.json");

    const age = files.ageMs(path);

    expect(age).toBeUndefined();
  });

  it("measures the age of a file from when it was last modified", () => {
    const path = join(temporaryRoot(), "saved.json");
    writeFileSync(path, "saved");
    const aMinuteAgo = new Date(Date.now() - 60_000);
    utimesSync(path, aMinuteAgo, aMinuteAgo);

    const age = files.ageMs(path);

    expect(age).toBeGreaterThanOrEqual(59_000);
  });

  it("does not throw when asked to remove a missing path", () => {
    const path = join(temporaryRoot(), "missing.json");

    expect(() => files.remove(path)).not.toThrow();
  });
});
