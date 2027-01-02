import type { RenewedLogin } from "./http-sign-in-service.schema.js";
/** How the service answered a request to renew a login. */
export type RenewalAnswer = ({
    outcome: "renewed";
} & RenewedLogin) | {
    outcome: "ended";
} | {
    outcome: "retry-later";
    afterSeconds: number;
};
/** The service that renews a login it issued. */
export interface SignInService {
    /** A service that does not answer, or answers with something else, is one to ask again later. */
    renew(request: {
        login: string;
        verifier: string;
    }): Promise<RenewalAnswer>;
}
