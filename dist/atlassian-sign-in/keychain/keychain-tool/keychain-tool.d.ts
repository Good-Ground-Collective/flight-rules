/** The programs a keychain is reached through, as named in messages. */
export declare const keychainToolNames: readonly ["the security tool", "secret-tool"];
export type KeychainToolName = (typeof keychainToolNames)[number];
export interface KeychainToolAnswer {
    status: number | null;
    /** The start of what the tool wrote, which can hold a secret. */
    stdout: string;
    /** Whether anything came on standard error, where that is noted. What came is not kept. */
    wroteToStderr: boolean;
}
/** Runs the tool once, with `input` as all it gets on standard input. */
export type KeychainToolCall = (args: string[], input?: string) => Promise<KeychainToolAnswer>;
export interface KeychainTool {
    /**
     * Gives one keychain operation one time limit for all the calls it makes, and throws a
     * `KeychainTimeoutError` when the limit passes.
     */
    within<T>(operation: (call: KeychainToolCall) => Promise<T>): Promise<T>;
}
