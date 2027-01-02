import { z } from "zod";

export const TimeLimitPropsSchema = z.object({
  timeoutMs: z.int().positive().max(60_000).describe("How long the task is waited for"),
  expiryMessage: z.string().min(1).describe("The message of the TimeoutError raised when the limit passes"),
});

export type TimeLimitProps = z.input<typeof TimeLimitPropsSchema>;
