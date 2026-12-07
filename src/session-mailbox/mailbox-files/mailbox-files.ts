import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface MailboxFiles {
  write(path: string, contents: string | Uint8Array): void;
  exists(path: string): boolean;
  read(path: string): string | undefined;
  remove(path: string): void;
  /** Creates the file (empty unless contents are given) only when none exists; false when someone else holds it. */
  createExclusive(path: string, contents?: string): boolean;
  /** Milliseconds since the file was last modified, or undefined when it does not exist. */
  ageMs(path: string): number | undefined;
}

/**
 * Follows the mailbox writing rule: folders at mode 0700, a dot-prefixed
 * temporary file at 0600 in the same folder, then a rename, so a reader never
 * sees half a message.
 */
export class AtomicMailboxFiles implements MailboxFiles {
  write(path: string, contents: string | Uint8Array): void {
    const folder = dirname(path);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const temp = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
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

export const mailboxFiles: MailboxFiles = new AtomicMailboxFiles();
