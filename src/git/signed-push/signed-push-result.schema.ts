import { z } from "zod";

export const SignedPushResultSchema = z.object({
  branch: z.string(),
  remote: z.string(),
  setUpstream: z.boolean(),
  head: z.string().describe("The commit the branch points at after the push, which is not the pre-push local head when commits were recreated"),
  commits: z
    .array(z.object({ local: z.string(), remote: z.string() }))
    .describe("Each recreated commit, oldest first, as the local SHA it replaced and the SHA GitHub gave it; empty when nothing was recreated"),
});

export type SignedPushResult = z.infer<typeof SignedPushResultSchema>;
