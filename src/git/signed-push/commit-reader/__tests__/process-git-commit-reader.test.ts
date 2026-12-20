import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProcessGitCommitReader } from "../process-git-commit-reader.js";

describe("ProcessGitCommitReader", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "commit-reader-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const readerPrinting = (output: string): ProcessGitCommitReader => {
    const shim = join(root, "git");
    writeFileSync(shim, `#!/bin/sh\nprintf '${output}'\n`);
    chmodSync(shim, 0o755);
    return new ProcessGitCommitReader({ cwd: root, env: { PATH: root, HOME: root, GIT_CONFIG_GLOBAL: join(root, "gitconfig") } });
  };

  it("rejects a blob size git does not report as a byte count", async () => {
    await expect(readerPrinting("garbage").blobSize("abc")).rejects.toThrow();
    await expect(readerPrinting("").blobSize("abc")).rejects.toThrow();
  });

  it("reads a blob size git reports", async () => {
    await expect(readerPrinting("42\n").blobSize("abc")).resolves.toBe(42);
  });

  it("rejects a rev-list line that is not object ids", async () => {
    await expect(readerPrinting("not-a-sha").commitRange({ remote: "origin", remoteHead: undefined })).rejects.toThrow();
  });

  it("rejects a diff-tree header that is not a raw header", async () => {
    await expect(
      readerPrinting("bogus\\0path\\0").changesOf({ commit: "a".repeat(40), firstParent: undefined }),
    ).rejects.toThrow();
  });
});
