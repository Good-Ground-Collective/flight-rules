import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { ExecutableSearch } from "./executable-search.js";
import { PathExecutableSearchPropsSchema, type PathExecutableSearchProps } from "./path-executable-search.schema.js";

export class PathExecutableSearch implements ExecutableSearch {
  private readonly env: Record<string, string | undefined>;

  constructor(props: PathExecutableSearchProps) {
    this.env = PathExecutableSearchPropsSchema.parse(props).env;
  }

  find(names: string[]): string | undefined {
    const folders = (this.env["PATH"] ?? "").split(delimiter).filter((folder) => folder !== "");

    return names.flatMap((name) => folders.map((folder) => join(folder, name))).find((path) => this.runnable(path));
  }

  private runnable(path: string): boolean {
    try {
      accessSync(path, constants.X_OK);
      return statSync(path).isFile();
    } catch {
      return false;
    }
  }
}
