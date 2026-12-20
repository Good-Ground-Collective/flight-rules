import { z } from "zod";
import { TreeEntrySchema } from "./tree-entry.schema.js";

export const GitDataTreeRequestSchema = z
  .object({
    baseTree: z.string().optional().describe("Tree the entries are laid over; omitted for a root commit"),
    entries: z.array(TreeEntrySchema),
  })
  .transform((request) => ({
    tree: request.entries,
    ...(request.baseTree === undefined ? {} : { base_tree: request.baseTree }),
  }));

export type GitDataTreeRequestInput = z.input<typeof GitDataTreeRequestSchema>;
