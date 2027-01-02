import type { SignInApproval } from "./browser-sign-in.js";
import { type LoopbackSignInAttemptProps } from "./loopback-sign-in-attempt.schema.js";
import type { SignInAttempt } from "./sign-in-attempt.js";
/** Waits for the first accepted answer, redeems it once, and closes the listener however it ends. */
export declare class LoopbackSignInAttempt implements SignInAttempt {
    readonly address: string;
    readonly approval: Promise<SignInApproval>;
    private readonly listener;
    private readonly waitMs;
    private readonly redeem;
    private readonly ending;
    constructor(props: LoopbackSignInAttemptProps);
    paste(address: string): boolean;
    cancel(): void;
    private approve;
    private awaitAnswer;
}
