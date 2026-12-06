import { execFileSync } from "node:child_process";
import { isAbsolute } from "node:path";

/** Finds the git top level of a directory. */
export class GitRepositoryRootFinder {
  find(cwd: string): string | undefined {
    if (!isAbsolute(cwd)) return undefined;
    try {
      const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
        cwd,
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 3000,
      }).trim();
      return root === "" ? undefined : root;
    } catch {
      return undefined;
    }
  }
}
