import { z } from "zod";

export const GitDataRefResponseSchema = z.object({ object: z.object({ sha: z.string() }) });
