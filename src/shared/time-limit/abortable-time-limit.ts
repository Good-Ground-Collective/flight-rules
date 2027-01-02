import { TimeLimitPropsSchema, type TimeLimitProps } from "./time-limit-props.schema.js";
import type { TimeLimit } from "./time-limit.js";

/** Races the task against a timer that aborts the task's signal, and clears the timer either way. */
export class AbortableTimeLimit implements TimeLimit {
  private readonly timeoutMs: number;
  private readonly expiryMessage: string;

  constructor(props: TimeLimitProps) {
    const parsed = TimeLimitPropsSchema.parse(props);
    this.timeoutMs = parsed.timeoutMs;
    this.expiryMessage = parsed.expiryMessage;
  }

  async run<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException(this.expiryMessage, "TimeoutError")),
      this.timeoutMs,
    );

    try {
      return await Promise.race([
        task(controller.signal),
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true }),
        ),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
}
