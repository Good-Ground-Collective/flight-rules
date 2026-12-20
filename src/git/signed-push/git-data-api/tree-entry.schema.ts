import { z } from "zod";

export const TreeEntrySchema = z.object({
  path: z.string(),
  mode: z.string(),
  type: z.enum(["blob", "commit"]),
  sha: z.string().nullable().optional().describe("Object the path holds; null deletes the path"),
  content: z.string().optional().describe("Text GitHub stores as a new blob; used instead of sha"),
});

export type TreeEntry = z.infer<typeof TreeEntrySchema>;
