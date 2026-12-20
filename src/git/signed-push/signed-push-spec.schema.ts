import { z } from "zod";

export const SignedPushSpecSchema = z.object({
  branch: z.string().min(1).describe("The branch to push; the checked-out HEAD must be on it"),
  remote: z.string().min(1).describe("The configured remote whose URL names the GitHub repository"),
  setUpstream: z.boolean().describe("Whether the local branch tracks the remote branch afterwards"),
});

export type SignedPushSpec = z.infer<typeof SignedPushSpecSchema>;
