import type { KeychainTool, KeychainToolCall } from "./keychain-tool.js";
import { type ProcessKeychainToolProps } from "./process-keychain-tool.schema.js";
/** Runs a keychain's command-line tool as a process of its own, without a shell. */
export declare class ProcessKeychainTool implements KeychainTool {
    private readonly env;
    private readonly path;
    private readonly name;
    private readonly timeoutMs;
    private readonly stderr;
    private readonly limit;
    constructor(props: ProcessKeychainToolProps);
    within<T>(operation: (call: KeychainToolCall) => Promise<T>): Promise<T>;
    /**
     * Runs the tool once. An aborted signal kills it and lets go of its pipes, which something it
     * started may still hold open, so that neither keeps this process alive.
     */
    private run;
}
