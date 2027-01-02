import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { AtomicFiles } from "./atomic-files.js";

const temporaryNameBytes = 6;
const temporaryName = new RegExp(`^\\.[0-9a-f]{${temporaryNameBytes * 2}}\\.tmp$`);

/**
 * Makes folders at mode 0700 and files at 0600. A write goes to a dot-prefixed
 * temporary file in the same folder and is then renamed, so a reader never sees
 * half a file.
 */
export class LocalAtomicFiles implements AtomicFiles {
  write(path: string, contents: string | Uint8Array): void {
    const folder = dirname(path);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const temp = join(folder, `.${randomBytes(temporaryNameBytes).toString("hex")}.tmp`);
    try {
      writeFileSync(temp, contents, { mode: 0o600 });
      renameSync(temp, path);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }

  read(path: string): string | undefined {
    try {
      return readFileSync(path, "utf-8");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }

  exists(path: string): boolean {
    return existsSync(path);
  }

  remove(path: string): void {
    rmSync(path, { force: true });
  }

  removeUnfinishedWrites(folder: string): void {
    let names: string[];
    try {
      names = readdirSync(folder);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
      throw error;
    }

    for (const name of names.filter((name) => temporaryName.test(name))) rmSync(join(folder, name), { force: true });
  }

  createExclusive(path: string, contents = ""): boolean {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    try {
      writeFileSync(path, contents, { flag: "wx", mode: 0o600 });
      return true;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") return false;
      throw error;
    }
  }

  ageMs(path: string): number | undefined {
    try {
      return Date.now() - statSync(path).mtimeMs;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }
}

export const atomicFiles: AtomicFiles = new LocalAtomicFiles();
