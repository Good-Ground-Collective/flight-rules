import { z } from "zod";
import type { SignInParty } from "../browser-sign-in-errors.js";

export const TimedJsonRequestPropsSchema = z.object({
  party: z.custom<SignInParty>((value) => typeof value === "string").describe("Who is asked, as errors name them"),
  timeoutMs: z.int().positive().max(60_000).describe("How long the request is waited for, its body included"),
});

export type TimedJsonRequestProps = z.input<typeof TimedJsonRequestPropsSchema>;

/** A body that is not JSON reads as `undefined`, which no expected shape accepts. */
export const JsonBodySchema = z.string().transform((text): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
});
