import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { PackageInstallError } from "./package-installer-errors.js";
import type { PackageInstallOutcome, PackageInstaller } from "./package-installer.js";

type ExecFileFn = (file: string, args: readonly string[], options: { cwd: string; timeout: number }) => Promise<unknown>;

const LockfilePackageInstallerPropsSchema = z.object({
  execFile: z
    .custom<ExecFileFn>((value) => typeof value === "function")
    .default(() => {
      const run = promisify(execFile);
      const execute: ExecFileFn = (file, args, options) => run(file, [...args], options);
      return execute;
    }),
  timeoutMs: z.number().int().positive().default(15 * 60_000),
});

const PackageJsonSchema = z.object({ packageManager: z.string().optional() });

const ManagerSchema = z.enum(["pnpm", "yarn", "npm"]);
type Manager = z.infer<typeof ManagerSchema>;

const lockfiles: ReadonlyArray<{ manager: Manager; file: string }> = [
  { manager: "pnpm", file: "pnpm-lock.yaml" },
  { manager: "yarn", file: "yarn.lock" },
  { manager: "npm", file: "package-lock.json" },
];

/**
 * Chooses the package manager from the lockfile the repository commits, or
 * from `packageManager` in `package.json` when several lockfiles are present,
 * and runs its frozen-lockfile install in the directory. A repository without
 * a lockfile has nothing reproducible to install, so it is skipped. pnpm links
 * from its shared store when the store and the directory share a filesystem.
 */
export class LockfilePackageInstaller implements PackageInstaller {
  private readonly execFile: ExecFileFn;
  private readonly timeoutMs: number;

  constructor(props: z.input<typeof LockfilePackageInstallerPropsSchema> = {}) {
    const parsed = LockfilePackageInstallerPropsSchema.parse(props);
    this.execFile = parsed.execFile;
    this.timeoutMs = parsed.timeoutMs;
  }

  async install(directory: string): Promise<PackageInstallOutcome> {
    const present = lockfiles.filter((lockfile) => existsSync(join(directory, lockfile.file)));
    if (present.length === 0) return "skipped";

    const declared = this.declaredManager(directory);
    const chosen = present.find((lockfile) => lockfile.manager === declared?.manager) ?? present[0];
    if (chosen === undefined) return "skipped";

    const args = this.installArgs(chosen.manager, directory, declared?.manager === chosen.manager ? declared.version : undefined);
    try {
      await this.execFile(chosen.manager, args, { cwd: directory, timeout: this.timeoutMs });
    } catch (cause) {
      throw new PackageInstallError({ manager: chosen.manager, directory, cause });
    }
    return "installed";
  }

  private declaredManager(directory: string): { manager: Manager; version: string } | undefined {
    try {
      const { packageManager } = PackageJsonSchema.parse(JSON.parse(readFileSync(join(directory, "package.json"), "utf8")));
      const [name, version] = (packageManager ?? "").split("@");
      const manager = ManagerSchema.safeParse(name);
      if (!manager.success || version === undefined || version === "") return undefined;
      return { manager: manager.data, version };
    } catch {
      return undefined;
    }
  }

  private installArgs(manager: Manager, directory: string, declaredVersion: string | undefined): string[] {
    if (manager === "pnpm") return ["install", "--frozen-lockfile"];
    if (manager === "npm") return ["ci"];
    return this.isYarnBerry(directory, declaredVersion) ? ["install", "--immutable"] : ["install", "--frozen-lockfile"];
  }

  private isYarnBerry(directory: string, declaredVersion: string | undefined): boolean {
    if (declaredVersion !== undefined) return !declaredVersion.startsWith("1.");
    return readFileSync(join(directory, "yarn.lock"), "utf8").includes("__metadata:");
  }
}
