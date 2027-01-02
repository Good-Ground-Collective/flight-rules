import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { z } from "zod";
import type { QaFileSystem } from "../../tasks/qa-instructions/qa-instructions.js";
import { UnsafeQaInstructionsPathError } from "./checkout-services-errors.js";
import { LaunchBoundQaFileSystemPropsSchema } from "./launch-bound-qa-file-system.schema.js";

export interface LaunchScopedQaFileSystem extends QaFileSystem {
  /** Throws, naming `requestedPath`, when `path` resolves outside the launch checkout. */
  requireInside(path: string, requestedPath?: string): void;
}

/** Restricts QA instruction reads to files whose resolved path stays in the launch checkout. */
export class LaunchBoundQaFileSystem implements LaunchScopedQaFileSystem {
  private readonly root: string;

  constructor(props: z.input<typeof LaunchBoundQaFileSystemPropsSchema>) {
    const parsed = LaunchBoundQaFileSystemPropsSchema.parse(props);
    this.root = realpathSync(parsed.root);
  }

  exists(path: string): boolean {
    if (!this.isInsideLaunch(path)) return false;
    return existsSync(path);
  }

  isFile(path: string): boolean {
    this.requireInside(path);
    return existsSync(path) && statSync(path).isFile();
  }

  readFile(path: string): string {
    this.requireInside(path);
    return readFileSync(path, "utf8");
  }

  requireInside(path: string, requestedPath: string = path): void {
    if (!this.isInsideLaunch(path)) {
      throw new UnsafeQaInstructionsPathError(
        `QA instructions path escapes the launch checkout: ${requestedPath}`,
      );
    }
  }

  private isInsideLaunch(path: string): boolean {
    const absolute = resolve(path);
    let existing = absolute;
    while (!existsSync(existing)) {
      const parent = dirname(existing);
      if (parent === existing) return false;
      existing = parent;
    }

    const realPath = realpathSync(existing);
    const relativePath = relative(this.root, realPath);
    return (
      relativePath === "" ||
      (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath))
    );
  }
}
