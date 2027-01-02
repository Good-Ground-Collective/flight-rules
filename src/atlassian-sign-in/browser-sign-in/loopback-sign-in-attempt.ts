import { setTimeout as delay } from "node:timers/promises";
import {
  SignInCancelledError,
  SignInDeclinedError,
  SignInFailedAtAtlassianError,
  SignInTimedOutError,
} from "./browser-sign-in-errors.js";
import type { SignInApproval } from "./browser-sign-in.js";
import type { CallbackAnswer } from "./callback-listener/callback-answer.schema.js";
import type { CallbackListener } from "./callback-listener/callback-listener.js";
import { LoopbackSignInAttemptPropsSchema, type LoopbackSignInAttemptProps } from "./loopback-sign-in-attempt.schema.js";
import type { SignInAttempt } from "./sign-in-attempt.js";

/** Waits for the first accepted answer, redeems it once, and closes the listener however it ends. */
export class LoopbackSignInAttempt implements SignInAttempt {
  readonly address: string;
  readonly approval: Promise<SignInApproval>;
  private readonly listener: CallbackListener;
  private readonly waitMs: number;
  private readonly redeem: (ticket: string, signal: AbortSignal) => Promise<SignInApproval>;
  private readonly ending = new AbortController();

  constructor(props: LoopbackSignInAttemptProps) {
    const parsed = LoopbackSignInAttemptPropsSchema.parse(props);
    this.address = parsed.address;
    this.listener = parsed.listener;
    this.waitMs = parsed.waitMs;
    this.redeem = parsed.redeem;

    this.approval = this.approve();
    this.approval.catch(() => undefined);
  }

  paste(address: string): boolean {
    return this.listener.offer(address);
  }

  cancel(): void {
    this.ending.abort();
  }

  private async approve(): Promise<SignInApproval> {
    try {
      const answer = await this.awaitAnswer();
      if (answer.kind === "declined") throw new SignInDeclinedError();
      if (answer.kind === "failed") throw new SignInFailedAtAtlassianError();

      return await this.redeem(answer.ticket, this.ending.signal);
    } catch (error) {
      if (this.ending.signal.aborted) throw new SignInCancelledError();
      throw error;
    } finally {
      await this.listener.close();
    }
  }

  private async awaitAnswer(): Promise<CallbackAnswer> {
    const waiting = new AbortController();
    const signal = AbortSignal.any([this.ending.signal, waiting.signal]);

    try {
      const answer = await Promise.race([this.listener.answer(), delay(this.waitMs, undefined, { signal })]);
      if (answer === undefined) throw new SignInTimedOutError();
      return answer;
    } finally {
      waiting.abort();
    }
  }
}
