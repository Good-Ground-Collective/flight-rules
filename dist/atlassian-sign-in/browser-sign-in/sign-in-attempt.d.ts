import type { SignInApproval } from "./browser-sign-in.js";
/** One sign-in waiting for its answer from the browser. */
export interface SignInAttempt {
    /** Where the person approves the sign-in. */
    readonly address: string;
    /** Settles once the answer has been redeemed, or rejects with why the attempt ended. */
    readonly approval: Promise<SignInApproval>;
    /** Hands over the address the browser ended on; false when it is not taken as this attempt's answer. */
    paste(address: string): boolean;
    /** Ends the attempt, which then rejects. Does nothing once it has settled. */
    cancel(): void;
}
