import type { TokenFilePermissions } from "./token-file-permissions.js";
import { type TokenFileProps } from "./token-file.schema.js";
/**
 * A file that holds a token and that something outside flight-rules keeps current.
 * Every call goes to the disk and nothing is held in memory, so a rewritten token takes effect at once.
 * A file that cannot be read is reported as a value, and the underlying error is dropped because it
 * quotes the path, which may be a token put in the wrong variable.
 */
export declare class TokenFile {
    private readonly path;
    constructor(props: TokenFileProps);
    /** The trimmed content, or `undefined` when the file is missing or cannot be read. */
    content(): Promise<string | undefined>;
    permissions(): Promise<TokenFilePermissions>;
}
