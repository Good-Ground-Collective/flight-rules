import type { CommandVersion } from "./command-version.js";
import { type PathCommandVersionProps } from "./path-command-version.schema.js";
/** How long `flight-rules --version` may take; the hook that waits for it has a longer timeout. */
export declare const commandVersionTimeoutMs = 2000;
/**
 * Asks the command on PATH for `--version`. It runs in its own process group, which is killed once the limit passes,
 * because the command is often a shell shim whose own child holds the output pipe open.
 */
export declare class PathCommandVersion implements CommandVersion {
    private readonly cwd;
    private readonly env;
    private readonly limit;
    constructor(props: PathCommandVersionProps);
    read(): Promise<string | undefined>;
    private output;
    private abandon;
}
