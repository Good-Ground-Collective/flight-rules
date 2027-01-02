import { type Keychain } from "./keychain.js";
import { type SecretToolKeychainProps } from "./secret-tool-keychain.schema.js";
/**
 * The keychain of a Linux desktop, such as GNOME Keyring, through `secret-tool`. A secret is only
 * ever written to the tool's standard input: arguments can be read by other programs.
 */
export declare class SecretToolKeychain implements Keychain {
    private readonly tool;
    constructor(props: SecretToolKeychainProps);
    read(id: string): Promise<string | undefined>;
    save(id: string, verifier: string): Promise<void>;
    delete(id: string): Promise<void>;
    private attributes;
    private find;
    /**
     * Returns only when a failed `lookup` or `clear` means there is no entry. Both end silently with
     * status 1 for a missing entry and for a locked keychain. `search` writes to standard output only
     * for an entry that is there, and what it writes is not kept.
     */
    private confirmMissing;
}
