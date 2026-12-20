import { z } from "zod";

export const PrUpdateBranchResultSchema = z.strictObject({
  number: z.number().int().positive(),
  expectedHeadSha: z.string().describe("The head commit the update was pinned to; GitHub refuses it when the branch has moved."),
  status: z.enum(["accepted", "rejected"]).describe("Accepted means GitHub is merging the base into the branch; rejected means the head moved or the merge conflicts."),
  message: z.string().describe("GitHub's own message for the outcome."),
});
