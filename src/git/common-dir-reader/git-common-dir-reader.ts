import { readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

/**
 * Finds the git common directory, which a main checkout and all its linked
 * worktrees share, by reading `.git` and `commondir` rather than starting git.
 */
export class GitCommonDirReader {
  find(cwd: string): string | undefined {
    if (!isAbsolute(cwd)) return undefined;
    let directory = resolve(cwd);
    for (;;) {
      const dotGit = join(directory, ".git");
      const kind = this.kindOf(dotGit);
      if (kind !== undefined) return kind === "directory" ? dotGit : this.fromPointer(directory, dotGit);
      const parent = dirname(directory);
      if (parent === directory) return undefined;
      directory = parent;
    }
  }

  private kindOf(path: string): "directory" | "file" | undefined {
    try {
      return statSync(path).isDirectory() ? "directory" : "file";
    } catch {
      return undefined;
    }
  }

  private fromPointer(directory: string, dotGit: string): string | undefined {
    try {
      const pointer = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf-8"))?.[1]?.trim();
      if (pointer === undefined) return undefined;
      const gitDir = resolve(directory, pointer);
      const common = this.readCommonDir(gitDir);
      return common === undefined ? gitDir : resolve(gitDir, common);
    } catch {
      return undefined;
    }
  }

  private readCommonDir(gitDir: string): string | undefined {
    try {
      const text = readFileSync(join(gitDir, "commondir"), "utf-8").trim();
      return text === "" ? undefined : text;
    } catch {
      return undefined;
    }
  }
}
