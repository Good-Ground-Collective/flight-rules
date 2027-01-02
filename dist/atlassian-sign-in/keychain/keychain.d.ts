/** The service every entry is filed under; the account is the login's id. */
export declare const keychainServiceName = "flight-rules";
/** The system's keychain, holding the verifier of each saved login under the login's id. */
export interface Keychain {
    /** The verifier, or `undefined` when the keychain has no entry for the login. */
    read(id: string): Promise<string | undefined>;
    /** Resolves only once the entry has been read back as it was given. */
    save(id: string, verifier: string): Promise<void>;
    /** Succeeds also when there is no entry. */
    delete(id: string): Promise<void>;
}
