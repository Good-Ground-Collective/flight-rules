/** Whether a worktree's dependencies were installed, or the repository has no lockfile to install from. */
export type PackageInstallOutcome = "installed" | "skipped";
/** Installs a checkout's dependencies from its lockfile, using the package manager the repository already uses. */
export interface PackageInstaller {
    install(directory: string): Promise<PackageInstallOutcome>;
}
