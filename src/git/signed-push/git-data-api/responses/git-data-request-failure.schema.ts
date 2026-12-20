import { z } from "zod";
import { GitDataRequestFailureResponseSchema } from "./git-data-request-failure-response.schema.js";

export const GitDataRequestFailureSchema = z.object({
  status: z.number().optional(),
  message: z.string().default("request failed"),
  response: GitDataRequestFailureResponseSchema.optional().describe(
    "Headers GitHub sent with the failure, which carry retry-after when it is throttling",
  ),
});
