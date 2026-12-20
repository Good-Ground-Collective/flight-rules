import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import { KeyFileMissingError, KeyFileModeError } from "./github-app-errors.js";

const KeyFileGuardPropsSchema = z.object({
  home: z.string().default(() => homedir()),
});
export type KeyFileGuardProps = z.input<typeof KeyFileGuardPropsSchema>;

/** Reads the app's private key, refusing a file other users could read. */
export class KeyFileGuard {
  private readonly home: string;

  constructor(props: KeyFileGuardProps = {}) {
    this.home = KeyFileGuardPropsSchema.parse(props).home;
  }

  read(path: string): string {
    const resolved = this.resolveHomePath(path);
    let stats;
    try {
      stats = statSync(resolved);
    } catch {
      throw new KeyFileMissingError(resolved);
    }

    if (!stats.isFile()) throw new KeyFileModeError({ path: resolved, reason: "is not a regular file" });
    const mode = stats.mode & 0o777;
    if (mode !== 0o600 && mode !== 0o400) {
      throw new KeyFileModeError({
        path: resolved,
        reason: `has mode ${mode.toString(8).padStart(3, "0")}, expected 600 or 400`,
      });
    }

    try {
      return readFileSync(resolved, "utf-8");
    } catch {
      throw new KeyFileMissingError(resolved);
    }
  }

  private resolveHomePath(path: string): string {
    if (path === "~") return this.home;
    if (path.startsWith("~/")) return join(this.home, path.slice(2));
    return resolve(this.home, path);
  }
}
