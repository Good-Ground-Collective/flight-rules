import { z } from "zod";

export const GitDataCommitResponseSchema = z.object({
  sha: z.string(),
  verification: z.object({ verified: z.boolean(), reason: z.string() }),
});
