/** Answers which directory, if any, is the main checkout a path sits in. */
export interface MainCheckoutDetector {
    /** The main checkout's root when `dir` is inside it, or undefined for a linked worktree, a submodule, or a path outside any repository. */
    mainCheckoutOf(dir: string): string | undefined;
}
