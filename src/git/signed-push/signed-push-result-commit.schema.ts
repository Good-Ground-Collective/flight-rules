import { z } from "zod";

export const SignedPushResultCommitSchema = z.object({
  local: z.string().describe("The local commit that was recreated"),
  remote: z.string().describe("The commit GitHub made in its place"),
});
