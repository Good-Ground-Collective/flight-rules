import { chmodSync, mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NodePnpmStoreFilesystemCheck } from "../pnpm-store-filesystem-check.js";

const directories: string[] = [];

function directory(): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "fr-pnpm-store-")));
  directories.push(path);
  return path;
}

function pnpmPrinting(storePath: string): string {
  const bin = directory();
  const script = join(bin, "pnpm");
  writeFileSync(script, `#!/bin/sh\necho ${storePath}\n`);
  chmodSync(script, 0o755);
  return bin;
}

function pnpmRepository(): string {
  const repository = directory();
  writeFileSync(join(repository, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  return repository;
}

afterEach(() => {
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe("NodePnpmStoreFilesystemCheck", () => {
  it("skips a repository that does not use pnpm", async () => {
    const repository = directory();
    writeFileSync(join(repository, "package.json"), JSON.stringify({ packageManager: "npm@10.0.0" }));
    const check = await new NodePnpmStoreFilesystemCheck({ cwd: repository, env: process.env }).inspect();
    expect(check).toMatchObject({
      name: "local:pnpm-store-filesystem",
      ok: true,
      required: false,
      detail: "skipped - not a pnpm repository",
    });
  });

  it("recognizes pnpm from the packageManager field", async () => {
    const repository = directory();
    writeFileSync(join(repository, "package.json"), JSON.stringify({ packageManager: "pnpm@9.0.0" }));
    const check = await new NodePnpmStoreFilesystemCheck({
      cwd: repository,
      env: { PATH: pnpmPrinting(directory()) },
    }).inspect();
    expect(check.detail).not.toContain("not a pnpm repository");
  });

  it("skips when pnpm is unavailable", async () => {
    const check = await new NodePnpmStoreFilesystemCheck({
      cwd: pnpmRepository(),
      env: { PATH: directory() },
    }).inspect();
    expect(check).toMatchObject({ ok: true, required: false });
    expect(check.detail).toContain("skipped");
  });

  it("passes when the store and the worktree root share a filesystem", async () => {
    const repository = pnpmRepository();
    const store = join(directory(), "store");
    mkdirSync(store);
    const check = await new NodePnpmStoreFilesystemCheck({
      cwd: repository,
      env: { PATH: pnpmPrinting(store) },
    }).inspect();
    expect(check).toMatchObject({ ok: true, required: false, code: "AVAILABLE" });
  });

  it("warns with a remedy when the store is on another filesystem", async () => {
    const check = await new NodePnpmStoreFilesystemCheck({
      cwd: pnpmRepository(),
      env: { PATH: pnpmPrinting("/dev/fr-pnpm-store") },
    }).inspect();
    expect(check).toMatchObject({
      name: "local:pnpm-store-filesystem",
      ok: false,
      required: false,
      code: "CROSS_FILESYSTEM",
      remedy: expect.stringContaining("storeDir"),
    });
  });
});
