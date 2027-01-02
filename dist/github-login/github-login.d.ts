/** The GitHub sign-in a person already has on this machine, used when they supply no token. */
export interface GitHubLogin {
    /** The token to sign a request with. Rejects when there is no login, or it must not be used. */
    token(): Promise<string>;
    /** Forgets the token in hand, so the next call asks for it again. */
    dropToken(): void;
    /** Every value this login has received that may be a token, for hiding from output. */
    seenSecrets(): string[];
}
