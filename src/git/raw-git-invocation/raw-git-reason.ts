import { z } from "zod";

/** Why raw git was needed: one non-empty line, recorded on the commit. */
export const RawGitReasonSchema = z
  .string()
  .trim()
  .min(1, "--reason must not be empty")
  .refine((reason) => !/[\r\n]/.test(reason), { message: "--reason must be a single line" });
