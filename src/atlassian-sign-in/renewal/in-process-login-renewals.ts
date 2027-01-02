import { AbortableTimeLimit } from "../../shared/time-limit/abortable-time-limit.js";
import type { LoginRenewals } from "./login-renewals.js";

const exitWaitMs = 8000;

export class InProcessLoginRenewals implements LoginRenewals {
  private readonly underway = new Set<Promise<unknown>>();

  track<T>(renewal: Promise<T>): Promise<T> {
    const forget = (): void => {
      this.underway.delete(renewal);
    };

    this.underway.add(renewal);
    void renewal.then(forget, forget);
    return renewal;
  }

  async finish(): Promise<void> {
    const limit = new AbortableTimeLimit({
      timeoutMs: exitWaitMs,
      expiryMessage: "the Jira login renewal was not finished in time",
    });

    try {
      await limit.run(() => Promise.allSettled(this.underway));
    } catch {
      return;
    }
  }
}

export const loginRenewals: LoginRenewals = new InProcessLoginRenewals();
