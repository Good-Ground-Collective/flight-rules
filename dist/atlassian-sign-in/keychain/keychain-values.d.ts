/** What may be handed to a keychain's tool, checked before anything is run. */
export interface KeychainValues {
    /** The account an entry is filed under. Refuses an id that could add to a command. */
    account(id: string): string;
    /** The value of the entry that holds this verifier. */
    entry(verifier: string): string;
}
export declare class CheckedKeychainValues implements KeychainValues {
    account(id: string): string;
    entry(verifier: string): string;
}
export declare const keychainValues: KeychainValues;
