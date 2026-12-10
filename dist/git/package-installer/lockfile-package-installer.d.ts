import { z } from "zod";
import type { PackageInstallOutcome, PackageInstaller } from "./package-installer.js";
type ExecFileFn = (file: string, args: readonly string[], options: {
    cwd: string;
    timeout: number;
}) => Promise<unknown>;
declare const LockfilePackageInstallerPropsSchema: z.ZodObject<{
    execFile: z.ZodDefault<z.ZodCustom<ExecFileFn, ExecFileFn>>;
    timeoutMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
/**
 * Chooses the package manager from the lockfile the repository commits, or
 * from `packageManager` in `package.json` when several lockfiles are present,
 * and runs its frozen-lockfile install in the directory. A repository without
 * a lockfile has nothing reproducible to install, so it is skipped. pnpm links
 * from its shared store when the store and the directory share a filesystem.
 */
export declare class LockfilePackageInstaller implements PackageInstaller {
    private readonly execFile;
    private readonly timeoutMs;
    constructor(props?: z.input<typeof LockfilePackageInstallerPropsSchema>);
    install(directory: string): Promise<PackageInstallOutcome>;
    private declaredManager;
    private installArgs;
    private isYarnBerry;
}
export {};
