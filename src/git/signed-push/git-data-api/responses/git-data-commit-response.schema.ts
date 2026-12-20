import { z } from "zod";
import { GitDataCommitVerificationSchema } from "./git-data-commit-verification.schema.js";

export const GitDataCommitResponseSchema = z.object({
  sha: z.string(),
  verification: GitDataCommitVerificationSchema,
});
