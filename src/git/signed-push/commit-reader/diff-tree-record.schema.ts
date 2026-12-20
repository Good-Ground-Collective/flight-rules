import { z } from "zod";
import { DiffTreeHeaderSchema } from "./diff-tree-header.schema.js";
import { TreeChangeSchema } from "./tree-change.schema.js";

export const DiffTreeRecordSchema = z
  .tuple([DiffTreeHeaderSchema, z.string().min(1)])
  .transform(([header, path]) => ({ path, ...header }))
  .pipe(TreeChangeSchema)
  .describe("One `git diff-tree -z` record: a raw header token followed by the path token");
