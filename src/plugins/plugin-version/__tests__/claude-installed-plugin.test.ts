import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClaudeInstalledPlugin } from "../claude-installed-plugin.js";

describe("ClaudeInstalledPlugin", () => {
  let root: string;
  let project: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "flight-rules-claude-plugin-"));
    project = join(root, "work", "project");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const record = (contents: string, configDir = join(root, ".claude")): void => {
    mkdirSync(join(configDir, "plugins"), { recursive: true });
    writeFileSync(join(configDir, "plugins", "installed_plugins.json"), contents);
  };
  const installs = (plugins: Record<string, unknown[]>): void => record(JSON.stringify({ version: 2, plugins }));
  const find = (cwd = project, env: Record<string, string> = {}) =>
    new ClaudeInstalledPlugin({ cwd, env: { HOME: root, ...env } }).find();

  it("reads a user install and names the command that updates it", () => {
    installs({ "flight-rules@flight-rules": [{ scope: "user", version: "3.72.0" }] });

    expect(find()).toEqual({ version: "3.72.0", updateCommand: "claude plugin update flight-rules@flight-rules" });
  });

  it("reads the record under CLAUDE_CONFIG_DIR", () => {
    const configDir = join(root, "elsewhere");
    record(JSON.stringify({ plugins: { "flight-rules@flight-rules": [{ scope: "user", version: "2.0.0" }] } }), configDir);

    expect(find(project, { CLAUDE_CONFIG_DIR: configDir })?.version).toBe("2.0.0");
  });

  const everyScope = (): void =>
    installs({
      "flight-rules@flight-rules": [
        { scope: "user", version: "1.0.0" },
        { scope: "project", projectPath: join(root, "work"), version: "2.0.0" },
        { scope: "project", projectPath: project, version: "3.0.0" },
        { scope: "local", projectPath: join(root, "other"), version: "4.0.0" },
      ],
    });

  it.each([
    ["the innermost project's install over an outer one and the user's", "work/project/src", "3.0.0"],
    ["the outer project's install beside the inner project", "work/sibling", "2.0.0"],
    ["the local install inside its project", "other", "4.0.0"],
    ["the user install outside every project", "unrelated", "1.0.0"],
    ["the user install in a folder whose name only starts like a project's", "other-project", "1.0.0"],
  ])("picks %s", (_title, folder, version) => {
    everyScope();

    expect(find(join(root, folder))?.version).toBe(version);
  });

  it("prefers a local install to a project one and names its scope in the update command", () => {
    installs({
      "flight-rules@flight-rules": [
        { scope: "local", projectPath: project, version: "2.0.0" },
        { scope: "project", projectPath: project, version: "1.0.0" },
      ],
    });

    expect(find()).toEqual({
      version: "2.0.0",
      updateCommand: "claude plugin update flight-rules@flight-rules --scope local",
    });
  });

  it("prefers the official marketplace to another one", () => {
    installs({
      "flight-rules@another": [{ scope: "user", version: "9.0.0" }],
      "flight-rules@flight-rules": [{ scope: "user", version: "1.0.0" }],
    });

    expect(find()?.version).toBe("1.0.0");
  });

  it.each([
    ["only another plugin is installed", { "flight-rules-extras@flight-rules": [{ scope: "user", version: "1.0.0" }] }],
    ["the only install is for another project", { "flight-rules@flight-rules": [{ scope: "project", projectPath: "/nowhere", version: "1.0.0" }] }],
    ["the install is a development build", { "flight-rules@flight-rules": [{ scope: "user", version: "0.0.0-dev" }] }],
    ["the install's version is not a release", { "flight-rules@flight-rules": [{ scope: "user", version: "unknown" }] }],
  ])("finds nothing when %s", (_title, plugins) => {
    installs(plugins);

    expect(find()).toBeUndefined();
  });

  it("finds nothing without a record", () => {
    expect(find()).toBeUndefined();
  });

  it.each([
    ["is not JSON", "{"],
    ["has no plugin list", "[]"],
  ])("finds nothing when the record %s", (_title, contents) => {
    record(contents);

    expect(find()).toBeUndefined();
  });
});
