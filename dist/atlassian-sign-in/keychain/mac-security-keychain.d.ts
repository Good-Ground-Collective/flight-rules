import { type Keychain } from "./keychain.js";
import { type MacSecurityKeychainProps } from "./mac-security-keychain.schema.js";
/**
 * The macOS keychain, through `/usr/bin/security`. A secret is only ever written to the tool's
 * standard input: arguments can be read by other programs. What the tool writes to standard error
 * is not collected.
 */
export declare class MacSecurityKeychain implements Keychain {
    private readonly tool;
    constructor(props: MacSecurityKeychainProps);
    read(id: string): Promise<string | undefined>;
    save(id: string, verifier: string): Promise<void>;
    delete(id: string): Promise<void>;
    private entryArguments;
    private find;
    private statusError;
}
