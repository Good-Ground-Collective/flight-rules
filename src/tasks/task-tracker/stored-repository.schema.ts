import { RepositorySlugSchema } from "../../git/repository/repository-slug.schema.js";

/** Reads a stored repository value, mapping anything missing or malformed to `null` so one bad body never fails a read. */
export const StoredRepositorySchema = RepositorySlugSchema.nullable().catch(null);
