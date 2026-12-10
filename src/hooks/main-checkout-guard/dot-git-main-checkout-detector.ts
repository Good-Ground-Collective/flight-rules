import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { MainCheckoutDetector } from "./main-checkout-detector.js";

/**
 * Tells a main checkout from a linked worktree by the first `.git` found
 * walking up: a directory is a main checkout, a `gitdir:` file is a linked
 * worktree. It never starts git and never goes by path prefix, because
 * ticket worktrees live inside the main checkout's own tree.
 */
export class DotGitMainCheckoutDetector implements MainCheckoutDetector {
  mainCheckoutOf(dir: string): string | undefined {
    let current = resolve(dir);
    for (;;) {
      const kind = this.kindOf(join(current, ".git"));
      if (kind === "directory") return current;
      if (kind === "file") return undefined;
      const parent = dirname(current);
      if (parent === current) return undefined;
      current = parent;
    }
  }

  private kindOf(path: string): "directory" | "file" | undefined {
    try {
      const stat = statSync(path);
      if (stat.isDirectory()) return "directory";
      return /^gitdir:/.test(readFileSync(path, "utf-8")) ? "file" : undefined;
    } catch {
      return undefined;
    }
  }
}
