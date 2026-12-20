import { z } from "zod";

export const GitDataCommitVerificationSchema = z.object({
  verified: z.boolean().describe("Whether GitHub signed the commit"),
  reason: z.string().describe("GitHub's verdict, such as valid or unsigned"),
});
