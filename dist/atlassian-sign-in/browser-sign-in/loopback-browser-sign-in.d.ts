import { type JiraLogin } from "../jira-login/jira-login.schema.js";
import type { BrowserSignIn, SignInApproval, SignInRequest } from "./browser-sign-in.js";
import { type LoopbackBrowserSignInProps } from "./loopback-browser-sign-in.schema.js";
import type { SignInAttempt } from "./sign-in-attempt.js";
/**
 * Sends the browser to the sign-in service and waits on the loopback address for it to come back
 * with a ticket. The ticket works only with a verifier that never leaves this computer until the
 * two are redeemed together.
 */
export declare class LoopbackBrowserSignIn implements BrowserSignIn {
    private readonly serviceUrl;
    private readonly waitMs;
    private readonly lockWaitMs;
    private readonly store;
    private readonly lock;
    private readonly service;
    private readonly sites;
    constructor(props: LoopbackBrowserSignInProps);
    start(request?: SignInRequest): Promise<SignInAttempt>;
    save(approval: SignInApproval, cloudId: string): Promise<JiraLogin>;
    private redeem;
}
