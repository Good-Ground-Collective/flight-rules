import type { z } from "zod";
import { RepositorySlugSchema } from "../../git/repository/repository-slug.schema.js";

export const ParsedRepositorySchema = RepositorySlugSchema.transform((slug) => {
  const [owner = "", name = ""] = slug.split("/");
  return { slug, owner, name };
});
export type ParsedRepository = z.output<typeof ParsedRepositorySchema>;
