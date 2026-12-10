import { execFileSync } from "node:child_process";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { WorktreeLocator } from "../../git/worktree-locator/worktree-locator.js";

const GitRepositoryRootFinderPropsSchema = z.object({
  worktrees: z.instanceof(WorktreeLocator).default(() => new WorktreeLocator()),
});
export type GitRepositoryRootFinderProps = z.input<typeof GitRepositoryRootFinderPropsSchema>;

/** Finds the git top level of a directory, and the main checkout a mission run is keyed by. */
export class GitRepositoryRootFinder {
  private readonly worktrees: WorktreeLocator;

  constructor(props: GitRepositoryRootFinderProps = {}) {
    this.worktrees = GitRepositoryRootFinderPropsSchema.parse(props).worktrees;
  }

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

  /** The main checkout when `cwd` is inside a linked worktree, otherwise the git top level, so every worktree of a repository shares one root. */
  findMain(cwd: string): string | undefined {
    if (!isAbsolute(cwd)) return undefined;
    return this.worktrees.mainCheckoutFor(cwd) ?? this.find(cwd);
  }
}
