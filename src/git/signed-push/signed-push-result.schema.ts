import { z } from "zod";
import { SignedPushResultCommitSchema } from "./signed-push-result-commit.schema.js";

export const SignedPushResultSchema = z.object({
  branch: z.string(),
  remote: z.string(),
  setUpstream: z.boolean(),
  head: z.string().describe("The commit the branch points at after the push, which is not the pre-push local head when commits were recreated"),
  commits: z
    .array(SignedPushResultCommitSchema)
    .describe("Each recreated commit, oldest first, as the local SHA it replaced and the SHA GitHub gave it; empty when nothing was recreated"),
});

export type SignedPushResult = z.infer<typeof SignedPushResultSchema>;
