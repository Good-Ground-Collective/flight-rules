import { z } from "zod";

export const GitDataRefObjectSchema = z.object({ sha: z.string().describe("The commit the ref points at") });
