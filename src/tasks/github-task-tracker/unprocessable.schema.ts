import { z } from "zod";

export const UnprocessableSchema = z.object({
  status: z.literal(422).describe("GitHub answers 422 when it refuses a request it understood"),
});
