import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LockfilePackageInstaller } from "../lockfile-package-installer.js";
import { PackageInstallError } from "../package-installer-errors.js";

describe("LockfilePackageInstaller", () => {
  let directory: string;
  const execFile = vi.fn();
  const installer = (): LockfilePackageInstaller => new LockfilePackageInstaller({ execFile, timeoutMs: 1234 });
  const touch = (name: string, contents = ""): void => writeFileSync(join(directory, name), contents);

  beforeEach(() => {
    directory = realpathSync(mkdtempSync(join(tmpdir(), "fr-install-")));
    execFile.mockReset().mockResolvedValue({ stdout: "", stderr: "" });
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("skips when there is no lockfile, even with a packageManager field", async () => {
    touch("package.json", JSON.stringify({ packageManager: "pnpm@9.0.0" }));
    expect(await installer().install(directory)).toBe("skipped");
    expect(execFile).not.toHaveBeenCalled();
  });

  it.each([
    ["pnpm-lock.yaml", "pnpm", ["install", "--frozen-lockfile"]],
    ["package-lock.json", "npm", ["ci"]],
    ["yarn.lock", "yarn", ["install", "--frozen-lockfile"]],
  ])("runs the frozen install for %s inside the directory", async (lockfile, manager, args) => {
    touch(lockfile);
    expect(await installer().install(directory)).toBe("installed");
    expect(execFile).toHaveBeenCalledWith(manager, args, { cwd: directory, timeout: 1234 });
  });

  it("uses an immutable install for yarn berry, found from the lockfile or packageManager", async () => {
    touch("yarn.lock", "__metadata:\n  version: 8\n");
    await installer().install(directory);
    expect(execFile).toHaveBeenLastCalledWith("yarn", ["install", "--immutable"], expect.anything());

    touch("yarn.lock", "");
    touch("package.json", JSON.stringify({ packageManager: "yarn@4.1.0" }));
    await installer().install(directory);
    expect(execFile).toHaveBeenLastCalledWith("yarn", ["install", "--immutable"], expect.anything());
  });

  it("lets packageManager choose between several lockfiles", async () => {
    touch("pnpm-lock.yaml");
    touch("package-lock.json");
    touch("package.json", JSON.stringify({ packageManager: "npm@10.0.0" }));
    await installer().install(directory);
    expect(execFile).toHaveBeenCalledWith("npm", ["ci"], expect.anything());
  });

  it("fails with a typed error when the install fails", async () => {
    touch("pnpm-lock.yaml");
    execFile.mockRejectedValue(new Error("boom"));
    await expect(installer().install(directory)).rejects.toBeInstanceOf(PackageInstallError);
  });
});
