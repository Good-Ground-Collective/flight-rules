import { z } from "zod";

/** A released `major.minor.patch` version. The version an un-bundled run reports does not match. */
export const PlainVersionSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^\d+\.\d+\.\d+$/);
