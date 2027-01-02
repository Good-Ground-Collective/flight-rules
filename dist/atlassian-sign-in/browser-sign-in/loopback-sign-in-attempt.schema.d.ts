import { z } from "zod";
import type { SignInApproval } from "./browser-sign-in.js";
import type { CallbackListener } from "./callback-listener/callback-listener.js";
export declare const LoopbackSignInAttemptPropsSchema: z.ZodObject<{
    address: z.ZodURL;
    listener: z.ZodCustom<CallbackListener, CallbackListener>;
    waitMs: z.ZodInt;
    redeem: z.ZodCustom<(ticket: string, signal: AbortSignal) => Promise<SignInApproval>, (ticket: string, signal: AbortSignal) => Promise<SignInApproval>>;
}, z.core.$strip>;
export type LoopbackSignInAttemptProps = z.input<typeof LoopbackSignInAttemptPropsSchema>;
