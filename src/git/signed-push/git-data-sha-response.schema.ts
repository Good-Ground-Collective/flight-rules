import { z } from "zod";

export const GitDataShaResponseSchema = z.object({ sha: z.string() });
