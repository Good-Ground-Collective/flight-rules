import type { SignInTokens } from "./sign-in-tokens.schema.js";
export interface TicketRedemption {
    ticket: string;
    verifier: string;
    signal: AbortSignal;
}
/** The service that holds the Atlassian app and turns an approved sign-in into tokens. */
export interface SignInService {
    /** Asks once; a ticket is never sent a second time. */
    redeem(redemption: TicketRedemption): Promise<SignInTokens>;
}
