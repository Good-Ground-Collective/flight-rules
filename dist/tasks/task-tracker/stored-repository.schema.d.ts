/** Reads a stored repository value, mapping anything missing or malformed to `null` so one bad body never fails a read. */
export declare const StoredRepositorySchema: import("zod").ZodCatch<import("zod").ZodNullable<import("zod").ZodString>>;
