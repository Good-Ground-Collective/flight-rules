import { z } from "zod";

export const ParentNotFoundSchema = z.object({
  status: z.literal(404).describe("GitHub answers 404 when an issue is not a sub-issue and so has no parent"),
});
