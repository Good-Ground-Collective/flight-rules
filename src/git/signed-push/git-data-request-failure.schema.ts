import { z } from "zod";

export const GitDataRequestFailureSchema = z.object({
  status: z.number().optional(),
  message: z.string().default("request failed"),
  response: z
    .object({ headers: z.record(z.string(), z.unknown()).default({}) })
    .optional()
    .describe("Headers GitHub sent with the failure, which carry retry-after when it is throttling"),
});
