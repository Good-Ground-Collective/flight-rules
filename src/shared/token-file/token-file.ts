import { readFile, stat } from "node:fs/promises";
import type { TokenFilePermissions } from "./token-file-permissions.js";
import { TokenFilePropsSchema, type TokenFileProps } from "./token-file.schema.js";

/**
 * A file that holds a token and that something outside flight-rules keeps current.
 * Every call goes to the disk and nothing is held in memory, so a rewritten token takes effect at once.
 * A file that cannot be read is reported as a value, and the underlying error is dropped because it
 * quotes the path, which may be a token put in the wrong variable.
 */
export class TokenFile {
  private readonly path: string;

  constructor(props: TokenFileProps) {
    this.path = TokenFilePropsSchema.parse(props).path;
  }

  /** The trimmed content, or `undefined` when the file is missing or cannot be read. */
  async content(): Promise<string | undefined> {
    try {
      return (await readFile(this.path, "utf8")).trim();
    } catch {
      return undefined;
    }
  }

  async permissions(): Promise<TokenFilePermissions> {
    try {
      const mode = (await stat(this.path)).mode & 0o777;
      return (mode & 0o077) === 0 ? { access: "owner-only" } : { access: "shared", mode };
    } catch {
      return { access: "unreadable" };
    }
  }
}
