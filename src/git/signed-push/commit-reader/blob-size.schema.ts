import { z } from "zod";

export const BlobSizeSchema = z
  .string()
  .regex(/^\d+$/, "Expected a byte count")
  .transform(Number)
  .pipe(z.number().int().nonnegative())
  .describe("The `git cat-file -s` output: a non-negative byte count");
