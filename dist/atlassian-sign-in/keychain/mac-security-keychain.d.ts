import type { Keychain } from "./keychain.js";
import { type MacSecurityKeychainProps } from "./mac-security-keychain.schema.js";
/**
 * The macOS keychain, through `/usr/bin/security`. A secret is only ever written to the tool's
 * standard input: arguments can be read by other programs.
 */
export declare class MacSecurityKeychain implements Keychain {
    private readonly env;
    private readonly securityPath;
    private readonly timeoutMs;
    private readonly limit;
    constructor(props: MacSecurityKeychainProps);
    read(id: string): Promise<string | undefined>;
    save(id: string, verifier: string): Promise<void>;
    delete(id: string): Promise<void>;
    /** Which entry a call is about. Nothing is run for an id that could add to the command. */
    private entryArguments;
    private find;
    private statusError;
    /** One time limit for all the calls an operation makes. */
    private within;
    /**
     * Runs the tool once. An aborted signal kills it and lets go of its pipes, which something it
     * started may still hold open, so that neither keeps this process alive. What it writes to
     * standard error is not collected.
     */
    private security;
}
