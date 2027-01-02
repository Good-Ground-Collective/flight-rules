import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TokenFile } from "../token-file.js";

describe("TokenFile", () => {
  let root: string;
  let path: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "fr-token-file-"));
    path = join(root, "token");
    writeFileSync(path, "  first-token\n", { mode: 0o600 });
    chmodSync(path, 0o600);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("gives the trimmed content and picks up a rewritten file", async () => {
    const tokenFile = new TokenFile({ path });
    expect(await tokenFile.content()).toBe("first-token");

    writeFileSync(path, "second-token\n");

    expect(await tokenFile.content()).toBe("second-token");
    expect(await tokenFile.permissions()).toEqual({ access: "owner-only" });
  });

  it("reports the permissions of a missing file as unknown", async () => {
    const tokenFile = new TokenFile({ path: join(root, "missing") });

    expect(await tokenFile.content()).toBeUndefined();
    expect(await tokenFile.permissions()).toEqual({ access: "unknown" });
  });

  it("gives no content for an empty file", async () => {
    writeFileSync(path, "");

    expect(await new TokenFile({ path }).content()).toBe("");
  });

  it("reads a 0644 file and reports that it is shared", async () => {
    chmodSync(path, 0o644);
    const tokenFile = new TokenFile({ path });

    expect(await tokenFile.content()).toBe("first-token");
    expect(await tokenFile.permissions()).toEqual({ access: "shared", mode: 0o644 });
  });
});
