import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CodexInstalledPlugin } from "../codex-installed-plugin.js";

describe("CodexInstalledPlugin", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "flight-rules-codex-plugin-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const version = (folder: string, marketplace = "flight-rules", home = join(root, ".codex")): void => {
    mkdirSync(join(home, "plugins", "cache", marketplace, "flight-rules", folder), { recursive: true });
  };
  const find = (env: Record<string, string> = {}) => new CodexInstalledPlugin({ env: { HOME: root, ...env } }).find();

  it("takes the highest version by number and names the commands that update it", () => {
    version("3.9.0");
    version("3.72.0");

    expect(find()).toEqual({
      version: "3.72.0",
      updateCommand: "codex plugin marketplace upgrade flight-rules && codex plugin add flight-rules@flight-rules",
    });
  });

  it("reads the cache under CODEX_HOME", () => {
    const home = join(root, "elsewhere");
    version("2.0.0", "flight-rules", home);

    expect(find({ CODEX_HOME: home })?.version).toBe("2.0.0");
  });

  it("counts only folders", () => {
    version("1.0.0");
    writeFileSync(join(root, ".codex", "plugins", "cache", "flight-rules", "flight-rules", "9.0.0"), "");

    expect(find()?.version).toBe("1.0.0");
  });

  it("prefers the official marketplace to another one", () => {
    version("9.0.0", "another");
    version("1.0.0");

    expect(find()?.version).toBe("1.0.0");
  });

  it("finds nothing for a development install, whatever versions sit beside it", () => {
    version("3.0.0");
    version("local");

    expect(find()).toBeUndefined();
  });

  it("finds nothing when no folder names a release", () => {
    version("0.0.0-dev");

    expect(find()).toBeUndefined();
  });

  it("finds nothing without a plugin cache", () => {
    expect(find()).toBeUndefined();
  });
});
