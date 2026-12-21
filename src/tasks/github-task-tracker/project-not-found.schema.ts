import { z } from "zod";

export const ProjectNotFoundSchema = z.object({
  errors: z
    .array(
      z.object({
        type: z.string().optional().describe("GraphQL error type, such as NOT_FOUND"),
        path: z
          .array(z.union([z.string(), z.number()]))
          .optional()
          .describe("Response field the error belongs to"),
      }),
    )
    .describe("Errors GitHub returned alongside the failed project lookup"),
});
