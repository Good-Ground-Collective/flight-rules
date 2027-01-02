import { z } from "zod";

/** The code Node gives a failed system call, and nothing else of the error. */
export const SystemErrorCodeSchema = z
  .object({ code: z.string() })
  .transform((error) => error.code)
  .catch("unknown");
