import { z } from "zod";
import type { SignInApproval } from "./browser-sign-in.js";
import type { CallbackListener } from "./callback-listener/callback-listener.js";

export const LoopbackSignInAttemptPropsSchema = z.object({
  address: z.url().describe("Where the person approves the sign-in"),
  listener: z.custom<CallbackListener>((value) => typeof value === "object" && value !== null),
  waitMs: z.int().positive().describe("How long the browser's answer is waited for"),
  redeem: z
    .custom<(ticket: string, signal: AbortSignal) => Promise<SignInApproval>>((value) => typeof value === "function")
    .describe("Turns the answer's ticket into what was approved"),
});

export type LoopbackSignInAttemptProps = z.input<typeof LoopbackSignInAttemptPropsSchema>;
