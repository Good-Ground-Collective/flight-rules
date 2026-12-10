import { z } from "zod";
import { WorktreeLocator } from "../../git/worktree-locator/worktree-locator.js";
declare const GitRepositoryRootFinderPropsSchema: z.ZodObject<{
    worktrees: z.ZodDefault<z.ZodInstanceOf<WorktreeLocator>>;
}, z.core.$strip>;
export type GitRepositoryRootFinderProps = z.input<typeof GitRepositoryRootFinderPropsSchema>;
/** Finds the git top level of a directory, and the main checkout a mission run is keyed by. */
export declare class GitRepositoryRootFinder {
    private readonly worktrees;
    constructor(props?: GitRepositoryRootFinderProps);
    find(cwd: string): string | undefined;
    /** The main checkout when `cwd` is inside a linked worktree, otherwise the git top level, so every worktree of a repository shares one root. */
    findMain(cwd: string): string | undefined;
}
export {};
