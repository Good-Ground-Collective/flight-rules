import type { MainCheckoutDetector } from "./main-checkout-detector.js";
/**
 * Tells a main checkout from a linked worktree by the first `.git` found
 * walking up: a directory is a main checkout, a `gitdir:` file is a linked
 * worktree. It never starts git and never goes by path prefix, because
 * ticket worktrees live inside the main checkout's own tree.
 */
export declare class DotGitMainCheckoutDetector implements MainCheckoutDetector {
    mainCheckoutOf(dir: string): string | undefined;
    private kindOf;
}
