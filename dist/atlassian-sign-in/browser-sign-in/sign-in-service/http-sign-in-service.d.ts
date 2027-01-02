import { type HttpSignInServiceProps } from "./http-sign-in-service.schema.js";
import type { SignInService, TicketRedemption } from "./sign-in-service.js";
import { type SignInTokens } from "./sign-in-tokens.schema.js";
/** Redeems a ticket at the service's `/token` route. */
export declare class HttpSignInService implements SignInService {
    private readonly address;
    private readonly request;
    constructor(props: HttpSignInServiceProps);
    redeem({ ticket, verifier, signal }: TicketRedemption): Promise<SignInTokens>;
}
