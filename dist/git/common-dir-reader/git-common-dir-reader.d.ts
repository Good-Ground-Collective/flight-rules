/**
 * Finds the git common directory, which a main checkout and all its linked
 * worktrees share, by reading `.git` and `commondir` rather than starting git.
 */
export declare class GitCommonDirReader {
    find(cwd: string): string | undefined;
    private kindOf;
    private fromPointer;
    private readCommonDir;
}
