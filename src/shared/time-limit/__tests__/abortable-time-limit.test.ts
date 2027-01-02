import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbortableTimeLimit } from "../abortable-time-limit.js";

describe("AbortableTimeLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const limit = new AbortableTimeLimit({ timeoutMs: 50, expiryMessage: "too slow" });

  it("passes the task's result through and clears the timer", async () => {
    await expect(limit.run(() => Promise.resolve("done"))).resolves.toBe("done");

    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes the task's rejection through and clears the timer", async () => {
    await expect(limit.run(() => Promise.reject(new Error("refused")))).rejects.toThrow("refused");

    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects with a TimeoutError and aborts the signal once the limit passes", async () => {
    let signal: AbortSignal | undefined;
    const outcome = limit.run((given) => {
      signal = given;
      return new Promise<never>(() => {});
    });
    const rejection = expect(outcome).rejects.toMatchObject({ name: "TimeoutError", message: "too slow" });

    await vi.advanceTimersByTimeAsync(50);

    await rejection;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
