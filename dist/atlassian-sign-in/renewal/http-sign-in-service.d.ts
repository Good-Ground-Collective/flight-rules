import { type HttpSignInServiceProps } from "./http-sign-in-service.schema.js";
import type { RenewalAnswer, SignInService } from "./sign-in-service.js";
/**
 * Renews a login with `POST <address>/refresh`. A redirect is not followed, so the login goes
 * nowhere but the address.
 */
export declare class HttpSignInService implements SignInService {
    private readonly address;
    constructor(props: HttpSignInServiceProps);
    renew(request: {
        login: string;
        verifier: string;
    }): Promise<RenewalAnswer>;
    private ask;
    private retryLater;
}
