import { z } from "zod";

export const GitDataRequestFailureResponseSchema = z.object({
  headers: z.record(z.string(), z.unknown()).default({}),
});
